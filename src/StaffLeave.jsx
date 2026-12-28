import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { indiaDate } from './dates'
import { range, thisMonth } from './money'
import MonthPicker from './MonthPicker.jsx'
import { t } from './i18n'

const SHIFTS = { lunch: t('Lunch'), dinner: t('Dinner'), day: t('Whole day') }

export default function StaffLeave({ me, isManager }) {
  const [month, setMonth] = useState(thisMonth())
  const [date, setDate] = useState(indiaDate())
  const [rows, setRows] = useState([])
  const [marked, setMarked] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [start, end] = range(month)
  // most messes have only a cook; the admin turns the maid on in Settings
  const staffList = me.messes.has_maid ? ['cook', 'maid'] : ['cook']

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
      <h2>{me.messes.has_maid ? t('Cook and maid leave') : t('Cook leave')}</h2>
      {error && <p className="error">{error}</p>}
      {isManager && (
        <>
          <label>{t('Date')} <input type="date" value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          {staffList.map((s) => (
            <div key={s} className="shift">
              <b className="cap">{t(s)}</b>
              <div>
                {[['', t('Working')], ...Object.entries(SHIFTS)].map(([v, label]) => (
                  <button key={v} type="button" disabled={busy}
                    className={(marked[s] ?? '') === v ? 'on' : ''} onClick={() => mark(s, v)}>{label}</button>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
      <MonthPicker month={month} onChange={setMonth} />
      {staffList.map((s) => {
        const mine = rows.filter((r) => r.staff === s)
        // a single shift counts as half a day
        const count = mine.reduce((n, r) => n + (r.shift === 'day' ? 1 : 0.5), 0)
        const days = mine.map((r) => Number(r.leave_date.slice(8)) + (r.shift === 'day' ? '' : ` ${SHIFTS[r.shift]}`))
        return (
          <p key={s}>
            <span className="cap">{t(s)}</span>: <b>{count === 1 ? t('{n} day off', { n: count }) : t('{n} days off', { n: count })}</b>{days.length > 0 && ` (${days.join(', ')})`}
          </p>
        )
      })}
    </article>
  )
}
