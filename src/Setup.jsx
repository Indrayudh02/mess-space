import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ask } from './ui'
import { signOut } from './push'
import { t } from './i18n'

export default function Setup({ onDone }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? ''))
  }, [])

  async function run(e, fn, args) {
    e.preventDefault()
    const values = args(new FormData(e.target))
    if (fn === 'create_mess' && !await ask(
      t('This creates a new, empty mess. If your mess already exists, log out and use the email you joined with.'),
      t('Create new mess'))) return
    setBusy(true)
    const { error } = await supabase.rpc(fn, values)
    setBusy(false)
    if (error) setError(error.message)
    else onDone()
  }

  return (
    <>
      <p className="muted">{t('Signed in as')} <b>{email}</b>. {t('Already in a mess? Log out and use the email you joined with.')}</p>
      <form onSubmit={(e) => run(e, 'join_mess', (f) => ({ invite: f.get('code') }))}>
        <h2>{t('Join your mess')}</h2>
        <input name="code" placeholder={t('Invite code')} required />
        <button disabled={busy}>{t('Join')}</button>
      </form>
      <form onSubmit={(e) => run(e, 'create_mess', (f) => ({ mess_name: f.get('mess'), my_name: f.get('name') }))}>
        <h2>{t('Or start a new one (manager)')}</h2>
        <input name="mess" placeholder={t('Mess name')} required />
        <input name="name" placeholder={t('Your name')} required />
        <button disabled={busy}>{t('Create mess')}</button>
      </form>
      {error && <p className="error">{error}</p>}
      <button className="link" onClick={() => signOut()}>{t('Log out')}</button>
    </>
  )
}
