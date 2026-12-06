import { useEffect, useMemo, useState } from 'react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bird, CircleHelp, Clock3, Coins, LogOut, Search, ShieldCheck, ShoppingBag, Store, Wallet } from 'lucide-react'

const money = (value = 0) => new Intl.NumberFormat('ru-RU').format(value)
const shortId = (id = '') => id.slice(0, 8)

function SetupNotice() {
  return <main className="setup-shell"><div className="setup-card">
    <div className="brand-mark"><Bird size={30}/></div><div className="eyebrow">EAGLE NETWORK</div>
    <h1>EAGLE <span>COIN</span></h1><p className="lead">Твоя внутренняя валюта. Переводи EGL, следи за балансом и историей операций.</p>
    <div className="setup-warning"><CircleHelp size={20}/><div><b>Нужно подключить базу данных</b><p>Основа сайта уже подготовлена. Для регистрации и настоящих переводов нужно создать Supabase-проект и добавить его URL и публичный ключ в настройки деплоя.</p></div></div>
    <div className="feature-grid"><div><Wallet/><b>Eagle Wallet</b><small>Баланс EGL</small></div><div><ArrowLeftRight/><b>Переводы</b><small>По @username</small></div><div><Clock3/><b>История</b><small>Все операции</small></div></div>
    <p className="footnote">EGL — внутренняя игровая единица сайта. Не криптовалюта и не денежный актив.</p>
  </div></main>
}

function PromoBanner() {
  const [promo, setPromo] = useState(null)
  useEffect(() => {
    supabase.rpc('get_promo_status').then(({data}) => {
      if (data?.[0]) setPromo(data[0])
    })
  }, [])
  return <section className="promo-banner">
    <div className="promo-gift"><Coins size={25}/></div>
    <div className="promo-copy">
      <span className="promo-kicker">АКЦИЯ ДЛЯ ПЕРВЫХ 100</span>
      <b>Первые 100 пользователей получат по 100 EGL в подарок!</b>
      <p>{promo ? (promo.remaining > 0 ? `Успей зарегистрироваться. Свободно мест: ${promo.remaining} из 100.` : 'Все 100 бонусных мест уже заняты.') : 'Бонус начисляется автоматически при создании аккаунта.'}</p>
    </div>
    <div className="promo-count">{promo ? `${promo.claimed}/100` : '100 EGL'}</div>
  </section>
}

function Auth({ onDone, confirmationMessage }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      if (mode === 'signup') {
        const clean = username.trim().toLowerCase().replace(/^@/, '')
        if (!/^[a-z0-9_]{3,20}$/.test(clean)) throw new Error('Username: 3–20 символов, латиница, цифры и _.')
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { username: clean }, emailRedirectTo: 'https://rustam21057l-cell.github.io/EAGLE-coin/?confirmed=1' } })
        if (error) throw error
        if (!data.session) setError('Проверь почту и подтверди регистрацию.')
        else onDone(data.session)
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        onDone(data.session)
      }
    } catch (e) { setError(e.message || 'Не удалось выполнить вход') }
    finally { setBusy(false) }
  }
  return <><PromoBanner/><section className="auth-card"><div className="brand-mark small"><Bird/></div><h2>{mode === 'login' ? 'С возвращением' : 'Создать аккаунт'}</h2><p>Войди в Eagle Wallet</p>
    {confirmationMessage && <div className="message">{confirmationMessage}</div>}<form onSubmit={submit}>{mode === 'signup' && <label>Username<input value={username} onChange={e=>setUsername(e.target.value)} placeholder="eagle_user" required maxLength={20}/></label>}
      <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required/></label>
      <label>Пароль<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Минимум 8 символов" minLength={8} required/></label>
      {error && <div className="message">{error}</div>}<button className="primary full" disabled={busy}>{busy ? 'Подожди…' : mode === 'login' ? 'Войти' : 'Зарегистрироваться'}</button>
    </form><button className="text-button" onClick={()=>{setMode(mode==='login'?'signup':'login');setError('')}}>{mode==='login'?'Нет аккаунта? Создать':'Уже есть аккаунт? Войти'}</button>
  </section></>
}

function Dashboard({ session, confirmationMessage }) {
  const [profile, setProfile] = useState(null)
  const [balance, setBalance] = useState(0)
  const [history, setHistory] = useState([])
  const [marketItems, setMarketItems] = useState([])
  const [orders, setOrders] = useState([])
  const [tab, setTab] = useState('wallet')
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [adminTarget, setAdminTarget] = useState('')
  const [adminAmount, setAdminAmount] = useState('')
  const [adminReason, setAdminReason] = useState('')
  const [adminAction, setAdminAction] = useState('credit')
  const [newItemTitle, setNewItemTitle] = useState('')
  const [newItemDescription, setNewItemDescription] = useState('')
  const [newItemPrice, setNewItemPrice] = useState('')
  const [newItemStock, setNewItemStock] = useState('')
  const user = session.user
  const isAdmin = user.app_metadata?.role === 'admin'

  async function load() {
    const itemsQuery = supabase.from('market_items').select('id,title,description,price,stock,active').order('price')
    if (!isAdmin) itemsQuery.eq('active', true)
    const [{data: p}, {data: w}, {data: tx}, {data: items}, {data: purchases}] = await Promise.all([
      supabase.from('profiles').select('id, username, created_at').eq('id', user.id).maybeSingle(),
      supabase.from('wallets').select('balance').eq('user_id', user.id).maybeSingle(),
      supabase.from('transactions').select('id, sender_id, recipient_id, amount, kind, reason, created_at, sender:profiles!transactions_sender_id_fkey(username), recipient:profiles!transactions_recipient_id_fkey(username)').or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`).order('created_at',{ascending:false}).limit(30),
      itemsQuery,
      supabase.from('market_orders').select('id,item_title,amount,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(10)
    ])
    setProfile(p); setBalance(w?.balance || 0); setHistory(tx || []); setMarketItems(items || []); setOrders(purchases || [])
  }
  useEffect(()=>{load()},[])
  async function transfer(e) {
    e.preventDefault(); setBusy(true); setNotice('')
    const to = recipient.trim().replace(/^@/,'').toLowerCase()
    const n = Number(amount)
    if (!Number.isSafeInteger(n) || n <= 0) { setNotice('Укажи целое положительное количество EGL.'); setBusy(false); return }
    const {error} = await supabase.rpc('transfer_egl', { p_recipient_username: to, p_amount: n })
    if (error) setNotice(error.message)
    else { setNotice('Перевод отправлен.'); setRecipient(''); setAmount(''); await load() }
    setBusy(false)
  }
  async function buyItem(item) {
    if (!window.confirm(`Купить «${item.title}» за ${money(item.price)} EGL?`)) return
    setBusy(true); setNotice('')
    const {error} = await supabase.rpc('purchase_market_item', { p_item_id: item.id })
    if (error) setNotice(error.message)
    else { setNotice(`Покупка «${item.title}» оформлена!`); await load() }
    setBusy(false)
  }
  async function adjustEgl(e) {
    e.preventDefault(); setBusy(true); setNotice('')
    const n = Number(adminAmount)
    if (!Number.isSafeInteger(n) || n <= 0) { setNotice('Укажи целую положительную сумму EGL.'); setBusy(false); return }
    const {error} = await supabase.rpc('admin_adjust_egl', {
      p_username: adminTarget.trim().replace(/^@/, ''),
      p_amount: n,
      p_reason: adminReason.trim(),
      p_credit: adminAction === 'credit'
    })
    if (error) setNotice(error.message)
    else { setNotice('Операция с EGL выполнена.'); setAdminAmount(''); setAdminReason(''); await load() }
    setBusy(false)
  }
  async function createMarketItem(e) {
    e.preventDefault(); setBusy(true); setNotice('')
    const price = Number(newItemPrice)
    const stock = newItemStock.trim() === '' ? null : Number(newItemStock)
    if (!Number.isSafeInteger(price) || price <= 0 || (stock !== null && (!Number.isSafeInteger(stock) || stock < 0))) {
      setNotice('Проверь цену и остаток товара.'); setBusy(false); return
    }
    const {error} = await supabase.rpc('admin_create_market_item', {
      p_title: newItemTitle.trim(), p_description: newItemDescription.trim(), p_price: price, p_stock: stock
    })
    if (error) setNotice(error.message)
    else { setNotice('Предмет добавлен в маркет.'); setNewItemTitle(''); setNewItemDescription(''); setNewItemPrice(''); setNewItemStock(''); await load() }
    setBusy(false)
  }
  async function toggleMarketItem(item) {
    setBusy(true); setNotice('')
    const {error} = await supabase.rpc('admin_set_market_item_active', {p_item_id:item.id,p_active:!item.active})
    if (error) setNotice(error.message)
    else { setNotice(item.active ? 'Предмет скрыт из маркета.' : 'Предмет снова доступен.'); await load() }
    setBusy(false)
  }
  async function logout() { await supabase.auth.signOut() }
  const visibleHistory = useMemo(()=>history.filter(x=>(x.sender?.username||'').includes(search.toLowerCase())||(x.recipient?.username||'').includes(search.toLowerCase())),[history,search])
  return <div className="app-shell"><header className="topbar"><a className="brand" href="#"><span className="brand-icon"><Bird/></span><span>EAGLE <b>COIN</b></span></a><div className="user-chip">@{profile?.username || '...'}</div><button className="icon-btn" onClick={logout} aria-label="Выйти"><LogOut size={18}/></button></header>
    <main className="dashboard">{confirmationMessage && <div className="message">{confirmationMessage}</div>}<PromoBanner/><div className="welcome"><div><div className="eyebrow">EAGLE WALLET</div><h1>Привет, {profile?.username || 'орёл'} 👋</h1><p>Твой центр управления EGL</p></div><div className="avatar"><Bird/></div></div>
      <section className="balance-card"><div className="balance-top"><span><Coins size={17}/> ОБЩИЙ БАЛАНС</span><span className="live-dot">● Активен</span></div><div className="balance-value">{money(balance)} <small>EGL</small></div><div className="balance-bottom"><span>Внутренние единицы EAGLE COIN</span><span>№ {shortId(user.id)}</span></div></section>
      <nav className="tabs"><button className={tab==='wallet'?'active':''} onClick={()=>setTab('wallet')}><Wallet/>Кошелёк</button><button className={tab==='send'?'active':''} onClick={()=>setTab('send')}><ArrowUpRight/>Перевести</button><button className={tab==='market'?'active':''} onClick={()=>setTab('market')}><Store/>Маркет</button>{isAdmin&&<button className={tab==='admin'?'active':''} onClick={()=>setTab('admin')}><ShieldCheck/>Админка</button>}</nav>
      {tab==='wallet' && <section className="panel"><div className="panel-heading"><div><h2>Последние операции</h2><p>История движения EGL</p></div><Clock3/></div><div className="history-search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Поиск по username"/></div>
        {visibleHistory.length===0?<div className="empty"><div className="empty-icon"><Coins/></div><b>Пока тихо</b><p>Здесь появятся твои переводы и начисления.</p></div>:visibleHistory.map(t=>{const incoming=t.recipient_id===user.id;return <div className="transaction" key={t.id}><div className={'tx-icon '+(incoming?'in':'out')}>{incoming?<ArrowDownLeft/>:<ArrowUpRight/>}</div><div className="tx-main"><b>{t.kind==='promo_reward'?'Бонус за регистрацию':t.kind==='admin_credit'?'Начисление':t.kind==='market_purchase'?'Покупка в Eagle Market':t.kind==='admin_debit'?'Списание администратора':incoming?'От '+(t.sender?.username||'пользователя'):'Кому '+(t.recipient?.username||'пользователю')}</b><small>{new Date(t.created_at).toLocaleString('ru-RU')}{t.reason ? ` · ${t.reason}` : ''}</small></div><strong className={incoming?'positive':'negative'}>{incoming?'+':'−'}{money(t.amount)} EGL</strong></div>})}
      </section>}
      {tab==='send' && <section className="panel"><div className="panel-heading"><div><h2>Отправить EGL</h2><p>Перевод по уникальному username</p></div><ArrowLeftRight/></div><form className="transfer-form" onSubmit={transfer}><label>Получатель<input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="@username" required/></label><label>Количество EGL<input type="number" min="1" step="1" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Например, 100" required/></label><div className="available">Доступно: <b>{money(balance)} EGL</b></div>{notice&&<div className="message">{notice}</div>}<button className="primary full" disabled={busy}>{busy?'Отправляем…':'Подтвердить перевод'}</button></form></section>}
      {tab==='market' && <section className="panel"><div className="panel-heading"><div><h2>Eagle Market</h2><p>Покупай цифровые предметы за EGL</p></div><ShoppingBag/></div>{notice && <div className="message market-message">{notice}</div>}<div className="market-grid">{marketItems.length===0 ? <div className="empty"><div className="empty-icon"><Store/></div><b>Пока нет товаров</b><p>Каталог скоро пополнится.</p></div> : marketItems.map(item=><article className="market-item" key={item.id}><div className="market-item-art"><ShoppingBag/></div><div className="market-item-copy"><b>{item.title}</b><p>{item.description}</p><small>{item.stock===null?'Без ограничения':`Осталось: ${item.stock}`}{isAdmin&&!item.active?' · Скрыт':''}</small></div><div className="market-item-buy"><strong>{money(item.price)} <small>EGL</small></strong>{isAdmin ? <button className="primary" disabled={busy} onClick={()=>toggleMarketItem(item)}>{item.active?'Скрыть':'Опубликовать'}</button> : <button className="primary" disabled={busy || item.stock===0 || balance<item.price} onClick={()=>buyItem(item)}>{item.stock===0?'Нет в наличии':balance<item.price?'Не хватает EGL':'Купить'}</button>}</div></article>)}</div><div className="orders-block"><h3>Мои покупки</h3>{orders.length===0?<p className="orders-empty">Покупок пока нет.</p>:orders.map(order=><div className="order-row" key={order.id}><span><b>{order.item_title}</b><small>{new Date(order.created_at).toLocaleString('ru-RU')}</small></span><strong>−{money(order.amount)} EGL</strong></div>)}</div></section>}
      {tab==='admin'&&isAdmin&&<section className="panel admin-panel">
        <div className="panel-heading"><div><h2>Админ-панель</h2><p>Все операции проверяются сервером</p></div><ShieldCheck/></div>
        {notice&&<div className="message market-message">{notice}</div>}
        <h3 className="admin-section-title">Выдать или списать EGL</h3>
        <form className="transfer-form" onSubmit={adjustEgl}>
          <label>Username пользователя<input value={adminTarget} onChange={e=>setAdminTarget(e.target.value)} placeholder="@username" required/></label>
          <label>Количество EGL<input type="number" min="1" step="1" value={adminAmount} onChange={e=>setAdminAmount(e.target.value)} placeholder="Например, 100" required/></label>
          <label>Причина операции<input value={adminReason} onChange={e=>setAdminReason(e.target.value)} placeholder="Например, награда за конкурс" minLength={3} maxLength={200} required/></label>
          <label>Тип операции<select value={adminAction} onChange={e=>setAdminAction(e.target.value)}><option value="credit">Начислить EGL</option><option value="debit">Списать EGL</option></select></label>
          <button className="primary full" disabled={busy}>{busy?'Выполняем…':'Подтвердить операцию'}</button>
        </form>
        <div className="orders-block">
          <h3 className="admin-section-title">Добавить предмет в маркет</h3>
          <form className="transfer-form" onSubmit={createMarketItem}>
            <label>Название<input value={newItemTitle} onChange={e=>setNewItemTitle(e.target.value)} maxLength={60} minLength={3} required placeholder="Название предмета"/></label>
            <label>Описание<input value={newItemDescription} onChange={e=>setNewItemDescription(e.target.value)} maxLength={300} placeholder="Краткое описание"/></label>
            <label>Цена в EGL<input type="number" min="1" step="1" value={newItemPrice} onChange={e=>setNewItemPrice(e.target.value)} required placeholder="Цена"/></label>
            <label>Остаток (пусто = без ограничений)<input type="number" min="0" step="1" value={newItemStock} onChange={e=>setNewItemStock(e.target.value)} placeholder="Без ограничений"/></label>
            <button className="primary full" disabled={busy}>{busy?'Добавляем…':'Добавить предмет'}</button>
          </form>
        </div>
        <div className="orders-block">
          <h3 className="admin-section-title">Управление предметами</h3>
          {marketItems.map(item=><div className="admin-item-row" key={item.id}><span><b>{item.title}</b><small>{money(item.price)} EGL · {item.active?'Опубликован':'Скрыт'}</small></span><button className="text-button" disabled={busy} onClick={()=>toggleMarketItem(item)}>{item.active?'Скрыть':'Опубликовать'}</button></div>)}
        </div>
      </section>}
      {isAdmin&&tab!=='admin'&&<div className="admin-note"><ShieldCheck size={18}/> Администраторский аккаунт распознан. Управление балансами и товарами находится во вкладке «Админка».</div>}
      <footer>© EAGLE COIN · EGL — внутренняя игровая валюта</footer>
    </main></div>
}

export default function App() {
  const [session,setSession] = useState(null)
  const [ready,setReady] = useState(false)
  const [confirmationMessage] = useState(() => new URLSearchParams(window.location.search).get('confirmed') === '1' ? 'Почта подтверждена! Теперь можно пользоваться EAGLE COIN.' : '')
  useEffect(()=>{
    if(!isSupabaseConfigured){setReady(true);return}
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setReady(true)})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next))
    return ()=>subscription.unsubscribe()
  },[])
  if(!isSupabaseConfigured) return <SetupNotice/>
  if(!ready) return <div className="loading">Загружаем Eagle Wallet…</div>
  return session?<Dashboard session={session} confirmationMessage={confirmationMessage}/>:<main className="auth-shell"><Auth onDone={setSession} confirmationMessage={confirmationMessage}/></main>
}