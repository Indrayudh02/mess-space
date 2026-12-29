import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { indiaDate, isPast } from './dates'
import Away from './Away.jsx'
import { t } from './i18n'
import Plate from './Plate.jsx'
import Dish from './Dish.jsx'
import LateRequests, { AskLate, useLate } from './LateRequests.jsx'

const SLOTS = ['lunch', 'dinner']

export default function Meals({ me }) {
  const [day, setDay] = useState(0)
  const [members, setMembers] = useState([])
  const [rows, setRows] = useState(null)
  const [leave, setLeave] = useState([])
  const [menu, setMenu] = useState([])
  const [manager, setManager] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const date = indiaDate(day)

  const load = useCallback(async () => {
    const [m, r, off, dishes, mo] = await Promise.all([
      supabase.from('members').select('*').eq('mess_id', me.mess_id),
      supabase.from('meals').select('*').eq('mess_id', me.mess_id).eq('meal_date', date),
      supabase.from('staff_leave').select('staff, shift').eq('mess_id', me.mess_id).eq('leave_date', date),
      supabase.from('daily_menu').select('slot, dish').eq('mess_id', me.mess_id).eq('meal_date', date),
      supabase.from('months').select('manager_id').eq('mess_id', me.mess_id).eq('month', `${date.slice(0, 7)}-01`),
    ])
    const failed = m.error || r.error || off.error || dishes.error || mo.error
    if (failed) return setError(failed.message)
    setMembers(m.data.filter((x) => x.joined_on <= date && (!x.left_on || x.left_on >= date)))
    setRows(r.data)
    setLeave(off.data)
    setMenu(dishes.data)
    setManager(me.is_admin || mo.data[0]?.manager_id === me.id)
  }, [me, date])

  const late = useLate(me, load)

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
        <button className={day === 0 ? 'on' : ''} onClick={() => setDay(0)}>{t('Today')}</button>
        <button className={day === 1 ? 'on' : ''} onClick={() => setDay(1)}>{t('Tomorrow')}</button>
      </div>
      {error && <p className="error">{error}</p>}
      {late.error && <p className="error">{late.error}</p>}
      <LateRequests me={me} late={late} />
      {rows && leave.length > 0 && (
        <p className="error">{day === 0 ? t('Today') : t('Tomorrow')}: {leave.map((x) =>
          t('{staff} off ({shift})', { staff: t(x.staff), shift: x.shift === 'day' ? t('Whole day') : t(x.shift) })).join(', ')}</p>
      )}
      {!rows ? <p>{t('Loading…')}</p> : SLOTS.map((slot) => {
        const mine = find(me.id, slot)
        const cutoff = me.messes[`${slot}_cutoff`]
        const passed = isPast(date, cutoff)
        const locked = busy || passed
        const eating = members.filter((m) => find(m.id, slot).is_on)
        const guests = members.reduce((n, m) => n + find(m.id, slot).guests, 0)
        return (
          <article key={slot}>
            <h2>{t(slot === 'lunch' ? 'Lunch' : 'Dinner')}: {t('{n} meals', { n: eating.length + guests })}</h2>
            <small>{passed ? t('Cut-off passed') : t('Change before {time}', { time: cutoff.slice(0, 5) })}</small>
            <Dish key={date} me={me} date={date} slot={slot} canWrite={manager} onSaved={load}
              dish={menu.find((x) => x.slot === slot)?.dish ?? ''} />
            <Plate on={mine.is_on} disabled={locked} label={t('My meal')}
              onClick={() => save(slot, { is_on: !mine.is_on })} />
            {day === 0 && passed && <AskLate me={me} late={late} slot={slot} date={date} cutoff={cutoff} on={mine.is_on} />}
            <div className="row">
              <span>{t('My guests (₹{rate} each)', { rate: Number(me.messes.guest_rate) })}</span>
              <button disabled={locked || mine.guests === 0}
                onClick={() => save(slot, { guests: mine.guests - 1 })}>−</button>
              <b>{mine.guests}</b>
              <button disabled={locked || mine.guests === 10}
                onClick={() => save(slot, { guests: mine.guests + 1 })}>+</button>
            </div>
            <p>{t('Eating')}: {eating.map((m) => m.name).join(', ') || t('nobody')}
              {guests > 0 && ` + ${t('{n} guest(s)', { n: guests })}`}</p>
          </article>
        )
      })}
      <Away me={me} onChange={load} />
    </section>
  )
}
