import { useState } from 'react'
import { locale, t } from './i18n'

const zone = 'Asia/Kolkata'
const dayKey = (at) => new Date(at).toLocaleDateString('en-CA', { timeZone: zone })

function dayName(at) {
  const key = dayKey(at)
  if (key === dayKey(Date.now())) return t('Today')
  if (key === dayKey(Date.now() - 864e5)) return t('Yesterday')
  return new Date(at).toLocaleDateString(locale, { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' })
}

// finished duties, newest first, under one heading per day
export default function DoneList({ done, icons, name, meId }) {
  const [all, setAll] = useState(false)
  const days = []
  for (const d of all ? done : done.slice(0, 5)) {
    if (days.at(-1)?.key !== dayKey(d.done_at)) days.push({ key: dayKey(d.done_at), title: dayName(d.done_at), rows: [] })
    days.at(-1).rows.push(d)
  }

  return (
    <article className="donelist">
      <h2>{t('Recently done')}</h2>
      {days.map((day) => (
        <div key={day.key}>
          <h3>{day.title}</h3>
          <ul>
            {day.rows.map((d) => {
              const Icon = icons[d.kind]
              return (
                <li key={d.id}>
                  <span className={`icon ${d.kind}`}><Icon size={17} /></span>
                  <span className="who"><b>{d.member_id === meId ? t('You') : name(d.member_id)}</b>
                    <small className="cap">{t(d.kind)}</small></span>
                  <time dateTime={d.done_at}>{new Date(d.done_at)
                    .toLocaleTimeString(locale, { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true })}</time>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      {done.length > 5 && (
        <button type="button" className="link" onClick={() => setAll(!all)}>{all ? t('Show less') : t('Show more')}</button>
      )}
    </article>
  )
}
