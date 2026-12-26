import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { indiaDate, isPast } from './dates'
import Away from './Away.jsx'

const SLOTS = ['lunch', 'dinner']

export default function Meals({ me }) {
  const [day, setDay] = useState(0)
  const [members, setMembers] = useState([])
  const [rows, setRows] = useState(null)
  const [leave, setLeave] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const date = indiaDate(day)

  const load = useCallback(async () => {
    const [m, r, off] = await Promise.all([
      supabase.from('members').select('*').eq('mess_id', me.mess_id),
      supabase.from('meals').select('*').eq('mess_id', me.mess_id).eq('meal_date', date),
      supabase.from('staff_leave').select('staff, shift').eq('mess_id', me.mess_id).eq('leave_date', date),
    ])
    const failed = m.error || r.error || off.error
    if (failed) return setError(failed.message)
    setMembers(m.data.filter((x) => x.joined_on <= date && (!x.left_on || x.left_on >= date)))
    setRows(r.data)
    setLeave(off.data)
  }, [me, date])

  useEffect(() => {
    setRows(null)
    load()
    const timer = setInterval(load, 60000)
    return () => clearInterval(timer)
  }, [load])

  const find = (id, slot) =>
    rows.find((r) => r.member_id === id && r.slot === slot) ?? { is_on: true, guests: 0 }

  async function save(slot, change) {
    setBusy(true)
    const current = find(me.id, slot)
    const { error } = await supabase.from('meals').upsert(
      { mess_id: me.mess_id, member_id: me.id, meal_date: date, slot,
        is_on: current.is_on, guests: current.guests, ...change },
      { onConflict: 'member_id,meal_date,slot' },
    )
    setError(error ? error.message : '')
    await load()
    setBusy(false)
  }

  return (
    <section>
      <div className="row">
        <button className={day === 0 ? 'on' : ''} onClick={() => setDay(0)}>Today</button>
        <button className={day === 1 ? 'on' : ''} onClick={() => setDay(1)}>Tomorrow</button>
      </div>
      {error && <p className="error">{error}</p>}
      {rows && leave.length > 0 && (
        <p className="error">{day === 0 ? 'Today' : 'Tomorrow'}: {leave.map((x) =>
          `${x.staff} off (${x.shift === 'day' ? 'whole day' : x.shift})`).join(', ')}</p>
      )}
      {!rows ? <p>Loading…</p> : SLOTS.map((slot) => {
        const mine = find(me.id, slot)
        const cutoff = me.messes[`${slot}_cutoff`]
        const passed = isPast(date, cutoff)
        const locked = busy || passed
        const eating = members.filter((m) => find(m.id, slot).is_on)
        const guests = members.reduce((n, m) => n + find(m.id, slot).guests, 0)
        return (
          <article key={slot}>
            <h2>{slot === 'lunch' ? 'Lunch' : 'Dinner'}: {eating.length + guests} meals</h2>
            <small>{passed ? 'Cut-off passed' : `Change before ${cutoff.slice(0, 5)}`}</small>
            <div className="row">
              <span>My meal</span>
              <button className={mine.is_on ? 'on' : ''} disabled={locked}
                onClick={() => save(slot, { is_on: !mine.is_on })}>
                {mine.is_on ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="row">
              <span>My guests (₹{Number(me.messes.guest_rate)} each)</span>
              <button disabled={locked || mine.guests === 0}
                onClick={() => save(slot, { guests: mine.guests - 1 })}>−</button>
              <b>{mine.guests}</b>
              <button disabled={locked || mine.guests === 10}
                onClick={() => save(slot, { guests: mine.guests + 1 })}>+</button>
            </div>
            <p>Eating: {eating.map((m) => m.name).join(', ') || 'nobody'}
              {guests > 0 && ` + ${guests} guest(s)`}</p>
          </article>
        )
      })}
      <Away me={me} onChange={load} />
    </section>
  )
}
