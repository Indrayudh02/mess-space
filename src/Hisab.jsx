import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { rupees, thisMonth } from './money'
import MonthPicker from './MonthPicker.jsx'

export default function Hisab({ me }) {
  const [month, setMonth] = useState(thisMonth())
  const [result, setResult] = useState(null)

  useEffect(() => {
    let stale = false
    setResult(null)
    const args = { m: me.mess_id, mon: `${month}-01` }
    Promise.all([supabase.rpc('hisab', args), supabase.rpc('opening', args)]).then(([h, o]) => {
      if (stale) return
      const before = Object.fromEntries((o.data ?? []).map((x) => [x.member_id, Number(x.amount)]))
      setResult({ error: h.error || o.error, data: h.data?.map((r) => {
        const opening = before[r.member_id] ?? 0
        return { ...r, opening, balance: Math.round((Number(r.balance) + opening) * 100) / 100 }
      }) })
    })
    return () => { stale = true }
  }, [me, month])

  // your own card comes first
  const rows = result?.error || !result?.data ? null
    : [...result.data].sort((a, b) => (b.member_id === me.id) - (a.member_id === me.id))

  return (
    <section>
      <MonthPicker month={month} onChange={setMonth} />
      {!result && <p>Loading…</p>}
      {result?.error && <p className="error">{result.error.message}</p>}
      {rows?.length === 0 && <p>No members in this month.</p>}
      {rows?.length > 0 && <p>Meal rate so far: <b>{rupees(rows[0].meal_rate)}</b></p>}
      {rows?.map((r) => (
        <article key={r.member_id}>
          <h2>{r.member_id === me.id ? `${r.name} (you)` : r.name}</h2>
          <p className={r.balance < 0 ? 'error' : 'good'}>
            {r.balance < 0 ? `Has to pay ${rupees(-r.balance)}` : `Gets back ${rupees(r.balance)}`}
          </p>
          <details>
            <summary>Breakdown</summary>
            <dl>
              <dt>{r.meals} meals</dt><dd>{rupees(r.meal_cost)}</dd>
              <dt>{r.guest_meals} guest meals</dt><dd>{rupees(r.guest_cost)}</dd>
              <dt>Other costs</dt><dd>{rupees(r.other_share)}</dd>
              <dt>Gave</dt><dd>{rupees(r.paid)}</dd>
              {r.opening !== 0 && <><dt>Carried {r.opening > 0 ? 'extra' : 'due'}</dt><dd>{rupees(Math.abs(r.opening))}</dd></>}
            </dl>
          </details>
        </article>
      ))}
    </section>
  )
}
