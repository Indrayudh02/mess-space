import { useEffect, useState } from 'react'
import { t } from './i18n'

// Shows a button when a newer version has been published
export default function UpdateBanner() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function check() {
      try {
        const res = await fetch('/version.json', { cache: 'no-store' })
        const { build } = await res.json()
        if (build !== __BUILD__) setReady(true)
      } catch { /* offline: try again later */ }
    }
    check()
    const timer = setInterval(check, 5 * 60000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  if (!ready) return null
  return (
    <div className="update" role="status">
      <span>{t('A new version is available')}</span>
      <button onClick={() => window.location.reload()}>{t('Update')}</button>
    </div>
  )
}
