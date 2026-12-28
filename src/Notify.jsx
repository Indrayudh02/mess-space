import { useEffect, useState } from 'react'
import { Bell, BellRing } from 'lucide-react'
import { ask } from './ui'
import { pushSupported, subscribe } from './push'
import { t } from './i18n'

export default function Notify({ me }) {
  const [allowed, setAllowed] = useState(pushSupported && Notification.permission)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (allowed !== 'granted' || !navigator.onLine) return
    subscribe(me).then(() => setFailed(false), () => setFailed(true))
  }, [me, allowed])

  const on = allowed === 'granted' && !failed
  const label = on ? t('Notifications are on')
    : allowed === 'granted' ? t('Could not turn on notifications. Check your internet and reopen the app.')
      : allowed === 'default' ? t('Turn on notifications') : t('Notifications are blocked on this phone')

  return (
    <button className="bell" aria-label={label} title={label}
      onClick={() => (allowed === 'default'
        ? Notification.requestPermission().then(setAllowed) : ask(label, t('OK'), null))}>
      {on ? <BellRing size={18} /> : <Bell size={18} />}
    </button>
  )
}
