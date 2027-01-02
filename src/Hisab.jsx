import { Fragment, useEffect, useState } from 'react'
import { Share2, FileDown, Lock, MessageCircle, ChevronDown } from 'lucide-react'
import { supabase } from './supabase'
import { range, rupees, thisMonth } from './money'
import { ask, niceDate } from './ui'
import { indiaDate } from './dates'
import { t } from './i18n'
import CountUp from './CountUp.jsx'
import { summary, downloadPdf, monthName } from './report'
import MonthPicker from './MonthPicker.jsx'
import Wrapped from './Wrapped.jsx'
import { ITEMS } from './bills'

const initials = (full) => full.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()

const Line = ({ label, value }) => <><dt>{label}</dt><dd>{rupees(value)}</dd></>

// what a person owes this month, and what they have put in; the two add up to the balance
function charges(r) {
  const back = Number(r.est_back)
  return [
    [t('{n} meals', { n: r.meals }), r.meal_cost],
    Number(r.guest_meals) > 0 && [t('{n} guest meals', { n: r.guest_meals }), r.guest_cost],
    r.separate && [t('Establishment fee'), r.fee],
    r.separate && back !== 0 && [back > 0 ? t('Leftover back') : t('Establishment shortfall'), -back],
    !r.separate && [t('Other costs'), r.other_share],
    r.opening < 0 && [t('Carried due'), -r.opening],
  ].filter(Boolean)
}

function payments(r) {
  return [
    ...(r.separate
      ? [[t('Gave for meals'), r.meal_paid], [t('Gave for establishment'), r.est_paid]]
      : [[t('Gave'), r.paid]]),
    r.opening > 0 && [t('Carried extra'), r.opening],
  ].filter(Boolean)
}

// rent and the rest, each under its own name: paid out of what is to be paid
function OtherBills({ rows }) {
  const shown = Object.keys(ITEMS).map((item) => rows.find((x) => x.item === item))
    .filter((x) => x && [x.charged, x.carried, x.paid].some((v) => Number(v) !== 0))
  if (shown.length === 0) return null
  return (
    <>
      <h3>{t('Other bills (paid of total)')}</h3>
      <dl>
        {shown.map((x) => (
          <Fragment key={x.item}>
            <dt>{t(ITEMS[x.item])}</dt>
            <dd className={Number(x.due) >= 1 ? 'error' : 'good'}>{rupees(Number(x.paid))} / {rupees(Number(x.charged) + Number(x.carried))}</dd>
          </Fragment>
        ))}
      </dl>
    </>
  )
}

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
      supabase.rpc('bill_ledger', args),
    ]).then(([h, o, c, mo, b]) => {
      if (stale) return
      const before = Object.fromEntries((o.data ?? []).map((x) => [x.member_id, Number(x.amount)]))
      setResult({ month, error: h.error || o.error || b.error, closed: c.data?.[0], bills: b.data ?? [],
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
  const mine = rows?.find((r) => r.member_id === me.id)
  // Month Wrapped opens only on the last two days of the running month
  const wrapTime = month === thisMonth() && indiaDate(2).slice(0, 7) !== thisMonth()

  async function change(fn, question, yes) {
    if (!await ask(question, yes, t('Cancel'))) return
    setBusy(true)
    const { error } = await supabase.rpc(fn, { m: me.mess_id, mon: `${month}-01` })
    setMessage(error ? t(error.message) : '')
    setVersion((v) => v + 1)
    setBusy(false)
  }

  async function remind() {
    if (!(await ask(t('Send a payment reminder to everyone who has to pay?'), t('Send')))) return
    const { data, error } = await supabase.rpc('remind_dues', { m: me.mess_id })
    setMessage(error ? error.message
      : data ? t('Reminder sent to {n}. It arrives within 5 minutes.', { n: data }) : t('Already reminded today.'))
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
          {wrapTime && (
            <button className="wrap-open" onClick={() => setWrapped(true)}>🎁 {t('Month Wrapped')}</button>
          )}
          {wrapped && <Wrapped me={me} month={month} rows={current.data} onClose={() => setWrapped(false)} />}
          {mine && (
            <div className={`mybalance ${mine.balance < 0 ? 'due' : ''}`}>
              <small>{mine.balance < 0 ? t('You have to pay') : t('You get back')}</small>
              <b><CountUp value={Math.abs(mine.balance)} /></b>
            </div>
          )}
          <div className="stats">
            <div><small>{t('Meal rate')}</small><b>{rupees(rows[0].meal_rate)}</b></div>
            <div><small>{t('Total meals')}</small><b>{rows.reduce((n, r) => n + Number(r.meals), 0)}</b></div>
          </div>
        </>
      )}
      {rows?.length > 0 && (
        <article className="people">
          <h2>{t('Everyone')}</h2>
          {rows[0].separate && <small className="muted">{t('The amounts here are meals and establishment. Tap a name for rent and other bills.')}</small>}
          {rows.map((r) => (
            <details key={r.member_id}>
              <summary>
                <span className="face">{initials(r.name)}</span>
                <span className="who"><b>{r.member_id === me.id ? `${r.name} (${t('you')})` : r.name}</b>
                  <small>{t('{n} meals', { n: r.meals })}</small></span>
                <span className={`amount ${r.balance < 0 ? 'error' : 'good'}`}><b>{rupees(Math.abs(r.balance))}</b>
                  <small>{r.balance < 0 ? t('to pay') : t('gets back')}</small></span>
                <ChevronDown size={16} className="arrow" />
              </summary>
              <div className="bill">
                <h3>{t('Charges')}</h3>
                <dl>{charges(r).map(([label, value]) => <Line key={label} label={label} value={value} />)}</dl>
                <h3>{t('Paid')}</h3>
                <dl>{payments(r).map(([label, value]) => <Line key={label} label={label} value={value} />)}</dl>
                <OtherBills rows={current.bills.filter((x) => x.member_id === r.member_id)} />
              </div>
            </details>
          ))}
        </article>
      )}
      {rows?.length > 0 && (
        <>
          <div className="pair tools">
            <button onClick={share}><Share2 size={16} /> {t('Share to Arattai')}</button>
            <button onClick={whatsapp}><MessageCircle size={16} /> {t('Share to WhatsApp')}</button>
            <button disabled={busy} onClick={pdf}><FileDown size={16} /> {t('PDF report')}</button>
          </div>
        </>
      )}
      {rows?.length > 0 && current.isManager && month === thisMonth() && rows.some((r) => r.balance <= -1 && r.member_id !== me.id) && (
        <button onClick={remind}>🔔 {t('Remind everyone who has to pay')}</button>
      )}
      {message && <p className="muted" role="status">{message}</p>}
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
