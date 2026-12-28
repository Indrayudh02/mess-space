import { useState } from 'react'
import { t } from './i18n'

export default function AppVersion() {
  const [status, setStatus] = useState('')
  const [latest, setLatest] = useState('')
  const [busy, setBusy] = useState(false)

  async function check() {
    setBusy(true)
    setStatus(t('Checking…'))
    setLatest('')
    try {
      const res = await fetch('/version.json', { cache: 'no-store' })
      const { build, version } = await res.json()
      if (build === __BUILD__) setStatus(t('You have the latest version.'))
      else {
        setLatest(version ?? '')
        setStatus('')
      }
    } catch {
      setStatus(t('Could not check. Are you online?'))
    }
    setBusy(false)
  }

  return (
    <article className="version">
      <div className="row">
        <span><b>Mess Space {__APP_VERSION__}</b><small>{t('Build')} {__BUILD__.slice(0, 7)}</small></span>
        <button type="button" disabled={busy} onClick={check}>{t('Check for updates')}</button>
      </div>
      {status && <p className="muted" role="status">{status}</p>}
      {latest && (
        <div className="row" role="status">
          <span>{t('Version {v} is available', { v: latest })}</span>
          <button type="button" className="on" onClick={() => window.location.reload()}>{t('Update')}</button>
        </div>
      )}
    </article>
  )
}
