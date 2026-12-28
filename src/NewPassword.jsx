import { useState } from 'react'
import { supabase } from './supabase'
import { t } from './i18n'

export default function NewPassword({ onDone }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.updateUser(
      { password: new FormData(e.target).get('password') })
    setBusy(false)
    if (error) setError(error.message)
    else onDone()
  }

  return (
    <form onSubmit={submit}>
      <h1>{t('Set a new password')}</h1>
      <input name="password" type="password" placeholder={t('New password (6+ characters)')} minLength={6} required />
      <button disabled={busy}>{t('Save password')}</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}
