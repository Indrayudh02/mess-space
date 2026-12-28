import { useEffect, useState } from 'react'
import { Share2 } from 'lucide-react'
import { supabase } from './supabase'
import { range, rupees } from './money'
import { monthName } from './report'
import { celebrate } from './fun'
import { t } from './i18n'

// the highest score; no award if nobody scored or if too many people tie for it
function winners(scores) {
  const best = Math.max(0, ...scores.map((s) => s[1]))
  const top = scores.filter((s) => s[1] === best)
  if (!best || top.length > 2 || (top.length > 1 && top.length === scores.length)) return null
  return { names: top.map((s) => s[0]).join(' & '), best }
}

async function load(me, month, rows) {
  const [start, end] = range(month)
  const [done, spent] = await Promise.all([
    supabase.from('duty_done').select('member_id, kind').eq('mess_id', me.mess_id).gte('done_on', start).lte('done_on', end),
    supabase.from('expenses').select('amount').eq('mess_id', me.mess_id).eq('kind', 'bazar').eq('approved', true)
      .gte('spent_on', start).lte('spent_on', end),
  ])
  if (done.error || spent.error) throw done.error ?? spent.error
  const count = (test) => rows.map((r) => [r.name, done.data.filter((d) => d.member_id === r.member_id && test(d.kind)).length])
  const award = (emoji, title, scores, line) => {
    const w = winners(scores)
    return w && { emoji, title, name: w.names, line: t(line, { n: w.best }) }
  }
  const meals = rows.reduce((n, r) => n + Number(r.meals) + Number(r.guest_meals), 0)
  return {
    totals: [
      [t('Meals eaten'), String(meals)],
      [t('Spent on bazar'), rupees(spent.data.reduce((n, x) => n + Number(x.amount), 0))],
      [t('Meal rate'), rupees(rows[0].meal_rate)],
    ],
    awards: [
      award('🍛', t('Top eater'), rows.map((r) => [r.name, Number(r.meals)]), '{n} meals'),
      award('🛍️', t('Bazar hero'), count((k) => k === 'bazar'), '{n} bazar trips'),
      award('🤝', t('Guest king'), rows.map((r) => [r.name, Number(r.guest_meals)]), '{n} guest meals'),
      award('⭐', t('Hardest worker'), count(() => true), '{n} duties done'),
    ].filter(Boolean),
  }
}

// draws the card as a picture, so it can be sent to the group
function picture(mess, month, data) {
  const c = document.createElement('canvas')
  c.width = 1080
  c.height = 520 + data.awards.length * 210
  const g = c.getContext('2d')
  const text = (value, y, size, colour = '#fff', weight = 700, x = 540) => {
    g.fillStyle = colour
    g.textAlign = 'center'
    g.font = `${weight} ${size}px system-ui, sans-serif`
    g.fillText(value, x, y, x === 540 ? 940 : 320)
  }
  g.fillStyle = '#2a4d3c'
  g.fillRect(0, 0, c.width, c.height)
  text(mess, 110, 64)
  text(t('{month} Wrapped', { month: monthName(month) }), 180, 42, '#f6e3b8')
  data.totals.forEach(([label, value], i) => {
    text(value, 310, 58, '#fff', 700, 190 + i * 350)
    text(label, 360, 28, '#cfe0d4', 400, 190 + i * 350)
  })
  data.awards.forEach((a, i) => {
    const y = 430 + i * 210
    g.fillStyle = '#f7f8f3'
    g.beginPath()
    g.roundRect(60, y, 960, 180, 36)
    g.fill()
    text(`${a.emoji} ${a.title}`, y + 50, 32, '#5c685f', 400)
    text(a.name, y + 108, 52, '#232c27')
    text(a.line, y + 150, 30, '#2a4d3c', 400)
  })
  text('Mess Space', c.height - 40, 28, '#cfe0d4', 400)
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'))
}

export default function Wrapped({ me, month, rows, onClose }) {
  const [data, setData] = useState(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    load(me, month, rows).then((d) => { setData(d); celebrate(t('Your month, wrapped!')) },
      () => setMessage(t('Could not load. Are you online?')))
  }, [])

  // the phone's back button closes the card
  useEffect(() => {
    window.history.pushState({ ...window.history.state, wrapped: true }, '')
    window.addEventListener('popstate', onClose)
    return () => window.removeEventListener('popstate', onClose)
  }, [])

  async function share() {
    try {
      const file = new File([await picture(me.messes.name, month, data)], `mess-wrapped-${month}.png`, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
      else {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(file)
        link.download = file.name
        link.click()
        URL.revokeObjectURL(link.href)
        setMessage(t('Picture saved to your downloads'))
      }
    } catch (e) {
      if (e.name !== 'AbortError') setMessage(t('Could not share'))
    }
  }

  return (
    <div className="wrapped" role="dialog" aria-label={t('Month Wrapped')}>
      <button type="button" className="link" onClick={() => window.history.back()}>{t('Close')}</button>
      <h1>{t('{month} Wrapped', { month: monthName(month) })}</h1>
      {!data && !message && <p>{t('Loading…')}</p>}
      {data && (
        <>
          <div className="totals">
            {data.totals.map(([label, value]) => <div key={label}><b>{value}</b><small>{label}</small></div>)}
          </div>
          {data.awards.map((a, i) => (
            <article key={a.title} style={{ animationDelay: `${0.2 + i * 0.25}s` }}>
              <span>{a.emoji}</span><small>{a.title}</small><b>{a.name}</b><small>{a.line}</small>
            </article>
          ))}
          <button type="button" className="send" onClick={share}><Share2 size={16} /> {t('Share the card')}</button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  )
}
