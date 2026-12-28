import { useState } from 'react'
import { supabase } from './supabase'
import { Doc } from './Legal.jsx'
import LangSwitch from './LangSwitch.jsx'
import { t } from './i18n'

export default function Auth() {
  const [isNew, setIsNew] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [doc, setDoc] = useState('')

  async function forgot(e) {
    const email = e.target.form.elements.email
    if (!email.value || !email.checkValidity()) return setError(t('Type your email above, then tap Forgot password'))
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.value,
      { redirectTo: window.location.origin })
    setError(error ? error.message : t('If that email has an account, a reset link is on its way.'))
    setBusy(false)
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(e.target)
    const creds = { email: form.get('email'), password: form.get('password') }
    const { data, error } = isNew
      ? await supabase.auth.signUp(creds)
      : await supabase.auth.signInWithPassword(creds)
    if (error) setError(error.message)
    else if (!data.session) setError('Turn off "Confirm email" in Supabase (see README), then try another email.')
    setBusy(false)
  }

  // the form stays mounted so typed details survive reading a page
  return (
    <>
    {doc && <Doc title={doc} onBack={() => setDoc('')} />}
    <form onSubmit={submit} hidden={!!doc}>
      <h1>Mess Space</h1>
      <input name="email" type="email" placeholder={t('Email')} required />
      <input name="password" type="password" placeholder={t('Password (6+ characters)')} minLength={6} required />
      {isNew && (
        <label><input type="checkbox" required /> {t('I agree to the Terms and Privacy Policy')}</label>
      )}
      <button disabled={busy}>{isNew ? t('Create account') : t('Log in')}</button>
      {!isNew && <button type="button" className="link" disabled={busy} onClick={forgot}>{t('Forgot password?')}</button>}
      {error && <p className="error">{error}</p>}
      <button type="button" className="link" onClick={() => setIsNew(!isNew)}>
        {isNew ? t('I already have an account') : t('New here? Create an account')}
      </button>
      <p className="muted">
        {['Terms & Conditions', 'Privacy Policy'].map((page) => (
          <button type="button" className="link" key={page} onClick={() => setDoc(page)}>{t(page)}</button>
        ))}
      </p>
    </form>
    {!doc && <LangSwitch />}
    </>
  )
}
