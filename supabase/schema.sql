-- EAGLE COIN schema. Run once in Supabase SQL Editor.
-- EGL is an internal, non-redeemable game unit, not a blockchain asset.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references public.profiles(id),
  recipient_id uuid references public.profiles(id),
  amount bigint not null check (amount > 0),
  kind text not null check (kind in ('transfer','admin_credit','admin_debit')),
  created_at timestamptz not null default now(),
  check (sender_id is distinct from recipient_id)
);

create index if not exists transactions_sender_created_idx on public.transactions(sender_id, created_at desc);
create index if not exists transactions_recipient_created_idx on public.transactions(recipient_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "Profiles are publicly searchable" on public.profiles;
create policy "Profiles are publicly searchable" on public.profiles for select to authenticated using (true);
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
drop policy if exists "Users can read their own wallet" on public.wallets;
create policy "Users can read their own wallet" on public.wallets for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can read their own transactions" on public.transactions;
create policy "Users can read their own transactions" on public.transactions for select to authenticated using ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id);

-- New accounts get a profile and empty wallet. Username is validated by the table constraint.
create or replace function public.handle_new_eagle_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare chosen_username text;
begin
  chosen_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  if chosen_username !~ '^[a-z0-9_]{3,20}$' then
    chosen_username := 'eagle_' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  insert into public.profiles(id, username) values (new.id, chosen_username);
  insert into public.wallets(user_id, balance) values (new.id, 0);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_eagle on auth.users;
create trigger on_auth_user_created_eagle after insert on auth.users
for each row execute function public.handle_new_eagle_user();

-- Atomic transfer: lock both wallets, validate, update, and write ledger in one transaction.
create or replace function public.transfer_egl(p_recipient_username text, p_amount bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_sender uuid := auth.uid();
  v_recipient uuid;
  v_sender_balance bigint;
begin
  if v_sender is null then raise exception 'Требуется войти в аккаунт'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Сумма должна быть больше нуля'; end if;
  if p_amount > 1000000000 then raise exception 'Слишком большая сумма'; end if;
  select id into v_recipient from public.profiles where username = lower(regexp_replace(p_recipient_username, '^@', ''));
  if v_recipient is null then raise exception 'Пользователь не найден'; end if;
  if v_recipient = v_sender then raise exception 'Нельзя переводить EGL самому себе'; end if;

  perform 1 from public.wallets where user_id in (v_sender, v_recipient) order by user_id for update;
  select balance into v_sender_balance from public.wallets where user_id = v_sender;
  if v_sender_balance is null or v_sender_balance < p_amount then raise exception 'Недостаточно EGL'; end if;

  update public.wallets set balance = balance - p_amount, updated_at = now() where user_id = v_sender;
  update public.wallets set balance = balance + p_amount, updated_at = now() where user_id = v_recipient;
  insert into public.transactions(sender_id, recipient_id, amount, kind) values (v_sender, v_recipient, p_amount, 'transfer');
end;
$$;

revoke all on function public.transfer_egl(text, bigint) from public, anon;
grant execute on function public.transfer_egl(text, bigint) to authenticated;

-- Admin-only issuance and debit. Admin status must be set in trusted app_metadata, never user_metadata.
create or replace function public.admin_adjust_egl(p_username text, p_amount bigint, p_reason text, p_credit boolean default true)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_target uuid;
begin
  if auth.uid() is null or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'Недостаточно прав';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then raise exception 'Некорректная сумма'; end if;
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Укажи причину операции'; end if;
  select id into v_target from public.profiles where username = lower(regexp_replace(p_username, '^@', ''));
  if v_target is null then raise exception 'Пользователь не найден'; end if;
  perform 1 from public.wallets where user_id = v_target for update;
  if p_credit then
    update public.wallets set balance = balance + p_amount, updated_at = now() where user_id = v_target;
    insert into public.transactions(sender_id, recipient_id, amount, kind) values (null, v_target, p_amount, 'admin_credit');
  else
    update public.wallets set balance = balance - p_amount, updated_at = now() where user_id = v_target and balance >= p_amount;
    if not found then raise exception 'Недостаточно EGL у пользователя'; end if;
    insert into public.transactions(sender_id, recipient_id, amount, kind) values (v_target, null, p_amount, 'admin_debit');
  end if;
end;
$$;
revoke all on function public.admin_adjust_egl(text, bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_adjust_egl(text, bigint, text, boolean) to authenticated;

grant select on public.profiles, public.wallets, public.transactions to authenticated;
grant update (username) on public.profiles to authenticated;