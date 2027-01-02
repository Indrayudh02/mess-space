import { useCallback, useEffect, useState } from 'react'
import { supabase, openedFromReset, savedSession } from './supabase'
import { clearSaved } from './offline'
import OfflineBar from './OfflineBar.jsx'
import NewPassword from './NewPassword.jsx'
import Auth from './Auth.jsx'
import Setup from './Setup.jsx'
import Meals from './Meals.jsx'
import Members from './Members.jsx'
import Settings from './Settings.jsx'
import Info from './Legal.jsx'
import AppVersion from './AppVersion.jsx'
import LangSwitch from './LangSwitch.jsx'
import Intro from './Intro.jsx'
import { signOut } from './push'
import { useLive } from './live'
import Money from './Money.jsx'
import Hisab from './Hisab.jsx'
import Duties from './Duties.jsx'
import Notify from './Notify.jsx'
import Home from './Home.jsx'
import Notices from './Notices.jsx'
import Plan from './Plan.jsx'
import Bills from './Bills.jsx'
import { House, Utensils, ClipboardList, Wallet, Menu, ChevronLeft } from 'lucide-react'
import { t } from './i18n'

const TABS = { Home, Notices, Meals, Duties, Money, Hisab, Members, Settings, Info, Plan, Bills }
const BAR = [['Home', House], ['Meals', Utensils], ['Duties', ClipboardList], ['Money', Wallet], ['More', Menu]]

export default function App() {
  const [session, setSession] = useState(undefined)
  const [resetting, setResetting] = useState(openedFromReset)
  // the tour is shown once, to someone who is not logged in yet
  const [intro, setIntro] = useState(() => {
    try { return !localStorage.getItem('seen-intro') } catch { return false }
  })
  const endIntro = () => {
    try { localStorage.setItem('seen-intro', '1') } catch { /* private mode */ }
    setIntro(false)
  }

  useEffect(() => {
    // offline, a token refresh cannot succeed, so open with the saved login
    if (!navigator.onLine && savedSession()) setSession(savedSession())
    else supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setResetting(true)
      if (event === 'SIGNED_OUT') clearSaved()
      setSession(s ?? (!navigator.onLine ? savedSession() : null))
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <p>{t('Loading…')}</p>
  if (!session) return intro ? <Intro onDone={endIntro} /> : <Auth />
  if (resetting) return <NewPassword onDone={() => setResetting(false)} />
  return <Shell key={session.user.id} userId={session.user.id} />
}

function Shell({ userId }) {
  const [me, setMe] = useState(undefined)
  const [email, setEmail] = useState('')
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? ''))
  }, [])
  const [tab, setTab] = useState('Home')
  const [tour, setTour] = useState(false)
  const [error, setError] = useState('')
  const [plan, setPlan] = useState(null)

  const messId = me?.mess_id
  const loadPlan = useCallback(async () => {
    if (!messId) return
    const { data } = await supabase.rpc('plan_info', { m: messId })
    if (data) setPlan(data)
  }, [messId])
  useEffect(() => { loadPlan() }, [loadPlan])

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('members').select('*, messes(*)')
      .eq('user_id', userId).is('left_on', null).limit(1)
    if (error) return setError(error.message)
    setError('')
    setMe(data[0] ?? null)
  }, [userId])

  useEffect(() => { load() }, [load])

  // a fresh "me" makes the open screen read its data again; a failed try changes nothing
  const refresh = useCallback(async () => {
    const { data, error } = await supabase
      .from('members').select('*, messes(*)')
      .eq('user_id', userId).is('left_on', null).limit(1)
    if (!error) setMe(data[0] ?? null)
    loadPlan()
  }, [userId, loadPlan])
  useLive(refresh)

  useEffect(() => {
    const back = (e) => setTab(e.state?.tab ?? 'Home')
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])

  if (error) return <><p className="error">{error}</p><button onClick={load}>{t('Try again')}</button></>
  if (me === undefined) return <p>{t('Loading…')}</p>
  if (me === null) return <Setup onDone={load} />

  if (tour) return <Intro onDone={() => setTour(false)} />

  const Page = TABS[tab]

  // each screen goes into browser history, so the phone's back button works too
  const go = (to) => {
    if (to === tab) return
    window.history.pushState({ tab: to }, '')
    setTab(to)
    window.scrollTo(0, 0)
  }
  const initials = me.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const active = ['Notices', 'Hisab', 'Members', 'Settings', 'Info', 'Plan', 'Bills'].includes(tab) ? 'More' : tab

  return (
    <>
      <header>
        <button className="brand" onClick={() => { go('Home'); window.scrollTo(0, 0) }}>
          <span className="logo"><House size={20} /></span>
          <span><b>Mess Space</b><small>{me.messes.name}</small></span>
        </button>
        <Notify me={me} />
        <button className="avatar" aria-label={t('More')} onClick={() => go('More')}>{initials}</button>
      </header>
      <OfflineBar me={me} />
      {tab !== 'Plan' && plan?.billing && !plan.free && (!plan.active || plan.days <= 5) && (
        <button className="myturn" onClick={() => go('Plan')}>
          <b>{!plan.active ? t('Plan ended: the app is view-only. Tap to renew.') : t('Plan ends in {n} day(s). Tap to renew.', { n: plan.days })}</b>
        </button>
      )}
      {tab === 'More' ? (
        <section>
          <h1>{t('More')}</h1>
          <p className="muted">{t('Signed in as')} {email}</p>
          <button className="item" onClick={() => go('Notices')}>{t('Notice board')}</button>
          <button className="item" onClick={() => go('Bills')}>{t('Rent and other bills')}</button>
          <button className="item" onClick={() => go('Hisab')}>{t('Monthly hisab')}</button>
          <button className="item" onClick={() => go('Members')}>{t('Members')}</button>
          <button className="item" onClick={() => go('Plan')}>{t('Subscription')}</button>
          {me.is_admin && <button className="item" onClick={() => go('Settings')}>{t('Settings')}</button>}
          <button className="item" onClick={() => go('Info')}>{t('Help, terms and account')}</button>
          <button className="item" onClick={() => setTour(true)}>{t('App tour')}</button>
          <button className="item" onClick={() => signOut()}>{t('Log out')}</button>
          <LangSwitch />
          <AppVersion />
        </section>
      ) : (
        <>
          {active === 'More' && <button className="back" onClick={() => window.history.back()}><ChevronLeft size={18} /> {t('Back')}</button>}
          <Page me={me} go={go} reload={load} plan={plan} reloadPlan={loadPlan} />
        </>
      )}
      <nav>
        {BAR.map(([name, Icon]) => (
          <button key={name} className={active === name ? 'on' : ''} onClick={() => go(name)}>
            <Icon size={20} />{t(name)}
          </button>
        ))}
      </nav>
    </>
  )
}
