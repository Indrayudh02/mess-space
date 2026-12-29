import { useEffect, useState } from 'react'
import { signOut } from './push'
import { t, lang } from './i18n'
import NewPassword from './NewPassword.jsx'

const CONTACT = 'deyindrayudh2@gmail.com'
const UPDATED = '30 December 2026'

export const PAGES = {
  'Terms & Conditions': [
    ['Using Mess Space', 'Mess Space helps a shared mess record meals, duties and expenses. By creating an account you accept these terms.'],
    ['Your account', 'Give a real email, keep your password private and join only a mess you belong to.'],
    ['Entries and money', 'Members are responsible for what they enter. The admin and monthly manager approve and correct entries. Mess Space does not receive, hold or transfer your mess money: those payments happen directly in your UPI app. Check balances before paying.'],
    ['Subscription', 'A new mess is free for 30 days. The trial is given once: an admin who has had one, or a group of three or more moving over from the same mess, keeps the earlier end date. After that the plan costs ₹49 a month for up to 7 members and ₹10 for each extra member, paid by UPI to the operator and checked by hand. When a plan ends, records stay visible but cannot be added or changed until it is renewed. It does not renew or charge by itself. For a wrong or double payment, write to the contact address.'],
    ['Fair use', 'Do not try to access another mess, tamper with records or disrupt the service.'],
    ['No guarantee', 'The app is provided as it is, without warranty. It may have errors or be unavailable, so keep your own record of important payments.'],
    ['Changes', 'These terms may change. Continuing to use the app means you accept the updated terms.'],
  ],
  'Privacy Policy': [
    ['What is stored', 'Your email, name, meals, guest meals, duties, away dates, expenses, deposits and any UPI transaction ID you type, including for the subscription. If you turn on notifications, also the address used to reach your phone.'],
    ['Who can see it', 'Members of your mess can see the mess records. For subscription payments the operator sees the mess name, sender, member count and transaction ID. The operator of the app can access the database to run and fix it.'],
    ['Payment QR', 'The uploaded QR image is reachable by anyone who has its link.'],
    ['Services used', 'Supabase stores the data (Mumbai region), Cloudflare hosts the app, Gmail sends password reset emails and your browser’s push service (usually Google) delivers notifications.'],
    ['On your device', 'Your login and which notifications you have seen are saved in the browser. There are no ads or tracking tools added by us.'],
    ['Your choices', `To correct or delete your data, ask your mess admin or write to ${CONTACT}.`],
  ],
  'Help & FAQ': [
    ['Why can’t I change my meal?', 'The cut-off time has passed. If your mess allows late requests, you can ask within one hour and the monthly manager decides.'],
    ['Why can’t I add bazar?', 'Only the person with the bazar turn can, and only for today. The manager must approve it before it counts.'],
    ['How is the meal rate worked out?', 'Approved bazar spending divided by all members’ meals. Guest money is first taken off unless your mess adds it to the establishment leftover. The admin sets this under Settings, Hisab rules.'],
    ['Going home for a few days?', 'Use “Going away?” on the Meals tab.'],
    ['What is month closing?', 'After a month ends, the manager or admin can lock it from Monthly hisab. Only the admin can reopen it.'],
  ],
  About: [
    ['Mess Space', 'Built by Indrayudh Dey for Basonto Bilap.'],
    ['Contact', CONTACT],
  ],
}

export function Doc({ title, onBack }) {
  return (
    <section>
      {onBack && <button type="button" className="link" onClick={onBack}>‹ Back</button>}
      <h1>{t(title)}</h1>
      <p className="muted">{t('Last updated')} {UPDATED}</p>
      {lang === 'bn' && ['Terms & Conditions', 'Privacy Policy'].includes(title) && <p className="muted">{t('This page is in English.')}</p>}
      {PAGES[title].map(([head, body]) => (
        <article key={head}><h2>{t(head)}</h2><p>{t(body)}</p></article>
      ))}
    </section>
  )
}

export default function Info() {
  const [page, setPage] = useState(() => window.history.state?.page ?? '')

  useEffect(() => {
    const back = (e) => setPage(e.state?.page ?? '')
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])

  const open = (p) => {
    window.history.pushState({ tab: 'Info', page: p }, '')
    setPage(p)
    window.scrollTo(0, 0)
  }
  const [saved, setSaved] = useState(false)
  if (page === 'password') return saved
    ? <p className="good">{t('Password changed.')}</p>
    : <NewPassword onDone={() => setSaved(true)} />
  if (page) return <Doc title={page} />
  return (
    <section>
      <h1>{t('Help and legal')}</h1>
      {Object.keys(PAGES).map((name) => <button className="item" key={name} onClick={() => open(name)}>{t(name)}</button>)}
      <button className="item" onClick={() => { setSaved(false); open('password') }}>{t('Change password')}</button>
      <button className="item" onClick={() => signOut({ scope: 'global' })}>{t('Log out from all devices')}</button>
    </section>
  )
}
