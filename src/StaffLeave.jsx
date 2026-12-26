import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { indiaDate } from './dates'
import { range, thisMonth } from './money'
import MonthPicker from './MonthPicker.jsx'

const STAFF = ['cook', 'maid']
const SHIFTS = { lunch: 'Lunch', dinner: 'Dinner', day: 'Whole day' }

export default function StaffLeave({ me, isManager }) {
  const [month, setMonth] = useState(thisMonth())
  const [date, setDate] = useState(indiaDate())
  const [rows, setRows] = useState([])
  const [marked, setMarked] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [start, end] = range(month)

  const load = useCallback(async () => {
    const table = () => supabase.from('staff_leave').select('*').eq('mess_id', me.mess_id)
    const [list, day] = await Promise.all([
      table().gte('leave_date', start).lte('leave_date', end).order('leave_date'),
      table().eq('leave_date', date),
    ])
    const failed = list.error || day.error
    if (failed) return setError(failed.message)
    setRows(list.data)
    setMarked(Object.fromEntries(day.data.map((x) => [x.staff, x.shift])))
  }, [me, start, end, date])

  useEffect(() => { load() }, [load])

  async function mark(staff, shift) {
    setBusy(true)
    const row = { mess_id: me.mess_id, leave_date: date, staff }
    const { error } = shift
      ? await supabase.from('staff_leave').upsert({ ...row, shift }, { onConflict: 'mess_id,leave_date,staff' })
      : await supabase.from('staff_leave').delete().match(row)
    setError(error ? error.message : '')
    await load()
    setBusy(false)
  }

  return (
    <article>
      <h2>Cook and maid leave</h2>
      {error && <p className="error">{error}</p>}
      {isManager && (
        <>
          <label>Date <input type="date" value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          {STAFF.map((s) => (
            <div key={s} className="shift">
              <b className="cap">{s}</b>
              <div>
                {[['', 'Working'], ...Object.entries(SHIFTS)].map(([v, t]) => (
                  <button key={v} type="button" disabled={busy}
                    className={(marked[s] ?? '') === v ? 'on' : ''} onClick={() => mark(s, v)}>{t}</button>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
      <MonthPicker month={month} onChange={setMonth} />
      {STAFF.map((s) => {
        const mine = rows.filter((r) => r.staff === s)
        // a single shift counts as half a day
        const count = mine.reduce((n, r) => n + (r.shift === 'day' ? 1 : 0.5), 0)
        const days = mine.map((r) => Number(r.leave_date.slice(8)) + (r.shift === 'day' ? '' : ` ${r.shift}`))
        return (
          <p key={s}>
            <span className="cap">{s}</span>: <b>{count} {count === 1 ? 'day' : 'days'} off</b>{days.length > 0 && ` (${days.join(', ')})`}
          </p>
        )
      })}
    </article>
  )
}
