import { useEffect, useState } from 'react'
import { Share2, FileDown, Lock, MessageCircle } from 'lucide-react'
import { supabase } from './supabase'
import { range, rupees, thisMonth } from './money'
import { ask, niceDate } from './ui'
import { indiaDate } from './dates'
import { t } from './i18n'
import { summary, downloadPdf, monthName } from './report'
import MonthPicker from './MonthPicker.jsx'
import Wrapped from './Wrapped.jsx'

export default function Hisab({ me }) {
  const [month, setMonth] = useState(thisMonth())
  const [result, setResult] = useState(null)
  const [version, setVersion] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [wrapped, setWrapped] = useState(false)

  useEffect(() => {
    let stale = false
    const args = { m: me.mess_id, mon: `${month}-01` }
    Promise.all([
      supabase.rpc('hisab', args), supabase.rpc('opening', args),
      supabase.from('closed_months').select('closed_at').eq('mess_id', me.mess_id).eq('month', args.mon),
      supabase.from('months').select('manager_id').eq('mess_id', me.mess_id).eq('month', args.mon),
    ]).then(([h, o, c, mo]) => {
      if (stale) return
      const before = Object.fromEntries((o.data ?? []).map((x) => [x.member_id, Number(x.amount)]))
      setResult({ month, error: h.error || o.error, closed: c.data?.[0],
        isManager: me.is_admin || mo.data?.[0]?.manager_id === me.id,
        data: h.data?.map((r) => {
          const opening = before[r.member_id] ?? 0
          return { ...r, opening, balance: Math.round((Number(r.balance) + opening) * 100) / 100 }
        }) })
    })
    return () => { stale = true }
  }, [me, month, version])

  const current = result?.month === month ? result : null
  // your own card comes first
  const rows = current?.error || !current?.data ? null
    : [...current.data].sort((a, b) => (b.member_id === me.id) - (a.member_id === me.id))

  async function change(fn, question, yes) {
    if (!await ask(question, yes, t('Cancel'))) return
    setBusy(true)
    const { error } = await supabase.rpc(fn, { m: me.mess_id, mon: `${month}-01` })
    setMessage(error ? t(error.message) : '')
    setVersion((v) => v + 1)
    setBusy(false)
  }

  async function share() {
    const text = summary(me.messes.name, month, current.data, !!current.closed)
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        setMessage(t('Copied. Paste it in your Arattai group.'))
      }
    } catch (e) {
      if (e.name !== 'AbortError') setMessage(t('Could not share'))
    }
  }

  // WhatsApp has its own link, so it opens without the share menu
  const whatsapp = () => window.open(`https://wa.me/?text=${encodeURIComponent(
    summary(me.messes.name, month, current.data, !!current.closed))}`, '_blank', 'noopener')

  async function pdf() {
    setBusy(true)
    const [start, end] = range(month)
    const { data, error } = await supabase.from('expenses').select('*').eq('mess_id', me.mess_id)
      .eq('approved', true).gte('spent_on', start).lte('spent_on', end).order('spent_on')
    try {
      if (error) throw error
      await downloadPdf(me.messes.name, month, current.data, !!current.closed, data)
      setMessage(t('PDF saved to your downloads'))
    } catch { setMessage(t('Could not make the PDF. Are you online?')) }
    setBusy(false)
  }

  return (
    <section>
      <MonthPicker month={month} onChange={(m) => { setMessage(''); setMonth(m) }} />
      {!current && <p>{t('Loading…')}</p>}
      {current?.error && <p className="error">{current.error.message}</p>}
      {rows?.length === 0 && <p>{t('No members in this month.')}</p>}
      {rows?.length > 0 && (
        <>
          {current.closed && (
            <p className="offline"><Lock size={14} /> {t('Closed on {date}. Entries are locked.',
              { date: niceDate(indiaDate(0, current.closed.closed_at)) })}</p>
          )}
          <button className="wrap-open" onClick={() => setWrapped(true)}>🎁 {t('Month Wrapped')}</button>
          {wrapped && <Wrapped me={me} month={month} rows={current.data} onClose={() => setWrapped(false)} />}
          <p>{t('Meal rate so far')}: <b>{rupees(rows[0].meal_rate)}</b></p>
          <div className="pair tools">
            <button onClick={share}><Share2 size={16} /> {t('Share to Arattai')}</button>
            <button onClick={whatsapp}><MessageCircle size={16} /> {t('Share to WhatsApp')}</button>
            <button disabled={busy} onClick={pdf}><FileDown size={16} /> {t('PDF report')}</button>
          </div>
        </>
      )}
      {message && <p className="muted" role="status">{message}</p>}
      {rows?.map((r) => (
        <article key={r.member_id}>
          <h2>{r.member_id === me.id ? `${r.name} (${t('you')})` : r.name}</h2>
          <p className={r.balance < 0 ? 'error' : 'good'}>
            {r.balance < 0 ? t('Has to pay {x}', { x: rupees(-r.balance) }) : t('Gets back {x}', { x: rupees(r.balance) })}
          </p>
          <details>
            <summary>{t('Breakdown')}</summary>
            <dl>
              <dt>{t('{n} meals', { n: r.meals })}</dt><dd>{rupees(r.meal_cost)}</dd>
              <dt>{t('{n} guest meals', { n: r.guest_meals })}</dt><dd>{rupees(r.guest_cost)}</dd>
              {r.separate ? (
                <>
                  <dt>{t('Establishment fee')}</dt><dd>{rupees(r.fee)}</dd>
                  {Number(r.est_back) !== 0 && <><dt>{r.est_back > 0 ? t('Leftover back') : t('Establishment shortfall')}</dt><dd>{rupees(Math.abs(r.est_back))}</dd></>}
                  <dt>{t('Share of bills')}</dt><dd>{rupees(r.other_share)}</dd>
                  <dt>{t('Gave for meals')}</dt><dd>{rupees(r.meal_paid)}</dd>
                  <dt>{t('Gave for establishment')}</dt><dd>{rupees(r.est_paid)}</dd>
                  <dt>{t('Gave for bills')}</dt><dd>{rupees(r.bills_paid)}</dd>
                </>
              ) : (
                <>
                  <dt>{t('Other costs')}</dt><dd>{rupees(r.other_share)}</dd>
                  <dt>{t('Gave')}</dt><dd>{rupees(r.paid)}</dd>
                </>
              )}
              {r.opening !== 0 && <><dt>{r.opening > 0 ? t('Carried extra') : t('Carried due')}</dt><dd>{rupees(Math.abs(r.opening))}</dd></>}
            </dl>
          </details>
        </article>
      ))}
      {rows && current.isManager && (
        <article>
          <h2>{t('Month closing')}</h2>
          {current.closed ? (
            me.is_admin
              ? <button disabled={busy} onClick={() => change('reopen_month',
                t('Reopen {month}? Entries can be changed again.', { month: monthName(month) }), t('Reopen'))}>{t('Reopen month')}</button>
              : <p className="muted">{t('Only the admin can reopen it.')}</p>
          ) : month < thisMonth() ? (
            <button className="on" disabled={busy} onClick={() => change('close_month',
              t('Close {month}? Its meals, expenses and deposits can no longer be changed.', { month: monthName(month) }), t('Close month'))}>{t('Close month')}</button>
          ) : <p className="muted">{t('You can close this month after it ends.')}</p>}
        </article>
      )}
    </section>
  )
}
