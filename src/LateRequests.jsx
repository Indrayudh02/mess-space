import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { indiaDate } from './dates'
import { ask, niceDate } from './ui'
import { t } from './i18n'

// requests for this month, and who decides them
export function useLate(me, onChange) {
  const [data, setData] = useState({ rows: [], manager: null, members: [] })
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    if (!me.messes.late_off) return
    const month = `${indiaDate().slice(0, 7)}-01`
    const [r, mo, m] = await Promise.all([
      supabase.from('late_requests').select('*').eq('mess_id', me.mess_id).gte('meal_date', month).order('created_at', { ascending: false }),
      supabase.from('months').select('manager_id').eq('mess_id', me.mess_id).eq('month', month),
      supabase.from('members').select('id, name').eq('mess_id', me.mess_id),
    ])
    if (!r.error && !mo.error && !m.error) setData({ rows: r.data, manager: mo.data[0]?.manager_id, members: m.data })
  }, [me])

  useEffect(() => {
    load()
    const timer = setInterval(load, 30000)
    return () => clearInterval(timer)
  }, [load])

  async function call(fn, args) {
    const { error } = await supabase.rpc(fn, args)
    setError(error ? t(error.message) : '')
    await load()
    await onChange?.()
  }

  const name = (id) => data.members.find((m) => m.id === id)?.name ?? t('Unknown')
  const left = 3 - data.rows.filter((r) => r.member_id === me.id).length
  return { ...data, error, call, name, left }
}

// the button under my own meal, once its cut-off has passed
export function AskLate({ me, late, slot, date, cutoff, on }) {
  if (!me.messes.late_off) return null
  const mine = late.rows.find((r) => r.member_id === me.id && r.meal_date === date && r.slot === slot)
  if (mine) {
    return (
      <div className="row">
        <small>
          {mine.status === 'pending' && t('Waiting for {name} to approve', { name: late.name(late.manager) })}
          {mine.status === 'approved' && t('Turned off late, approved by {name}', { name: late.name(mine.decided_by) })}
          {mine.status === 'rejected' && t('Your late request was rejected')}
        </small>
        {mine.status === 'pending' && <button onClick={() => late.call('cancel_late', { req: mine.id })}>{t('Cancel')}</button>}
      </div>
    )
  }
  const closes = new Date(`${date}T${cutoff.slice(0, 5)}:00+05:30`).getTime() + 3600000
  if (!on || Date.now() > closes) return null
  if (!late.manager) return <small>{t('No manager is chosen for this month')}</small>
  if (late.left <= 0) return <small>{t('You have used all 3 requests this month')}</small>
  return (
    <button className="ask-late" onClick={async () => {
      if (await ask(t('Ask {name} to turn this meal off? {n} of 3 requests left this month.', { name: late.name(late.manager), n: late.left }), t('Send request'), t('Cancel'))) {
        late.call('request_late', { m: me.mess_id, slot })
      }
    }}>{t('Request to turn off')}</button>
  )
}

export default function LateRequests({ me, late }) {
  if (!me.messes.late_off || !late.rows.length) return null
  const waiting = late.rows.filter((r) => r.status === 'pending')
  const meal = (r) => `${niceDate(r.meal_date)} · ${t(r.slot)}`
  const status = { pending: t('Pending'), approved: t('Approved'), rejected: t('Rejected') }
  return (
    <>
      {late.manager === me.id && waiting.map((r) => (
        <article key={r.id} className="late">
          <b>{t('{name} wants a meal turned off', { name: late.name(r.member_id) })}</b>
          <small>{meal(r)}</small>
          <div className="pair">
            <button className="on" onClick={() => late.call('decide_late', { req: r.id, ok: true })}>{t('Approve')}</button>
            <button onClick={() => late.call('decide_late', { req: r.id, ok: false })}>{t('Reject')}</button>
          </div>
        </article>
      ))}
      <details>
        <summary>{t('Late requests this month')} ({late.rows.length})</summary>
        <ul>
          {late.rows.map((r) => (
            <li key={r.id}>{late.name(r.member_id)} · {meal(r)}<small> {status[r.status]}
              {r.decided_by ? ` · ${late.name(r.decided_by)}` : ''}</small></li>
          ))}
        </ul>
      </details>
    </>
  )
}
