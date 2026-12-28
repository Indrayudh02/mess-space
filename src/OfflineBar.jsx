import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { readOutbox, writeOutbox } from './offline'
import { rupees } from './money'
import { niceDate } from './ui'
import { t } from './i18n'

let sending = false

async function send(userMemberId) {
  if (sending || !navigator.onLine) return
  sending = true
  let sent = false
  for (const item of readOutbox().filter((x) => x.row.created_by === userMemberId)) {
    const { error } = await supabase.from('expenses').insert(item.row)
    // 23505: it already reached the server on an earlier try
    if (!error || error.code === '23505') {
      writeOutbox(readOutbox().filter((x) => x.row.id !== item.row.id))
      sent = true
    } else {
      writeOutbox(readOutbox().map((x) => (x.row.id === item.row.id ? { ...x, error: error.message } : x)))
    }
  }
  sending = false
  if (sent) window.dispatchEvent(new Event('outbox-sent'))
}

export default function OfflineBar({ me }) {
  const [online, setOnline] = useState(navigator.onLine)
  const [items, setItems] = useState(readOutbox)

  useEffect(() => {
    const update = () => setItems(readOutbox())
    const connected = () => { setOnline(true); send(me.id) }
    const lost = () => setOnline(false)
    window.addEventListener('outbox-changed', update)
    window.addEventListener('online', connected)
    window.addEventListener('offline', lost)
    send(me.id)
    return () => {
      window.removeEventListener('outbox-changed', update)
      window.removeEventListener('online', connected)
      window.removeEventListener('offline', lost)
    }
  }, [me])

  const mine = items.filter((x) => x.row.created_by === me.id)
  return (
    <>
      {!online && <p className="offline">{t('Offline · showing saved data. Meals can’t be changed.')}</p>}
      {mine.map(({ row, error }) => (
        <div className="offline" key={row.id}>
          {rupees(row.amount)} {row.note || t('bazar')} ({niceDate(row.spent_on)}) · {error ? `${t('not sent')}: ${error}` : t('waiting to send')}
          {error && (
            <button className="link" onClick={() => writeOutbox(readOutbox().filter((x) => x.row.id !== row.id))}>
              {t('Discard')}
            </button>
          )}
        </div>
      ))}
    </>
  )
}
