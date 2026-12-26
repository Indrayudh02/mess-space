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
import Money from './Money.jsx'
import Hisab from './Hisab.jsx'
import Duties from './Duties.jsx'
import Notify from './Notify.jsx'
import Home from './Home.jsx'
import { House, Utensils, ClipboardList, Wallet, Menu, ChevronLeft } from 'lucide-react'

const TABS = { Home, Meals, Duties, Money, Hisab, Members, Settings, Info }
const BAR = [['Home', House], ['Meals', Utensils], ['Duties', ClipboardList], ['Money', Wallet], ['More', Menu]]

export default function App() {
  const [session, setSession] = useState(undefined)
  const [resetting, setResetting] = useState(openedFromReset)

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

  if (session === undefined) return <p>Loading…</p>
  if (!session) return <Auth />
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
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('members').select('*, messes(*)')
      .eq('user_id', userId).is('left_on', null).limit(1)
    if (error) return setError(error.message)
    setError('')
    setMe(data[0] ?? null)
  }, [userId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const back = (e) => setTab(e.state?.tab ?? 'Home')
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])

  if (error) return <><p className="error">{error}</p><button onClick={load}>Try again</button></>
  if (me === undefined) return <p>Loading…</p>
  if (me === null) return <Setup onDone={load} />

  const Page = TABS[tab]

  // each screen goes into browser history, so the phone's back button works too
  const go = (t) => {
    if (t === tab) return
    window.history.pushState({ tab: t }, '')
    setTab(t)
    window.scrollTo(0, 0)
  }
  const initials = me.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const active = ['Hisab', 'Members', 'Settings', 'Info'].includes(tab) ? 'More' : tab

  return (
    <>
      <header>
        <span className="logo"><House size={20} /></span>
        <div><b>Mess Space</b><small>{me.messes.name}</small></div>
        <Notify me={me} />
        <button className="avatar" aria-label="More" onClick={() => go('More')}>{initials}</button>
      </header>
      <OfflineBar me={me} />
      {tab === 'More' ? (
        <section>
          <h1>More</h1>
          <p className="muted">Signed in as {email}</p>
          <button className="item" onClick={() => go('Hisab')}>Monthly hisab</button>
          <button className="item" onClick={() => go('Members')}>Members</button>
          {me.is_admin && <button className="item" onClick={() => go('Settings')}>Settings</button>}
          <button className="item" onClick={() => go('Info')}>Help, terms and account</button>
          <button className="item" onClick={() => supabase.auth.signOut()}>Log out</button>
          <AppVersion />
        </section>
      ) : (
        <>
          {active === 'More' && <button className="back" onClick={() => window.history.back()}><ChevronLeft size={18} /> Back</button>}
          <Page me={me} go={go} reload={load} />
        </>
      )}
      <nav>
        {BAR.map(([t, Icon]) => (
          <button key={t} className={active === t ? 'on' : ''} onClick={() => go(t)}>
            <Icon size={20} />{t}
          </button>
        ))}
      </nav>
    </>
  )
}
