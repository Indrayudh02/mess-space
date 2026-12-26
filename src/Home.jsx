import { useCallback, useEffect, useState } from 'react'
import { ShoppingBasket, Zap, Droplet, Receipt, Wheat, ChefHat, Trash2 } from 'lucide-react'
import { supabase } from './supabase'
import { niceDate } from './ui'
import { indiaDate, isPast } from './dates'
import { range, rupees, thisMonth } from './money'

const DUTIES = [['cooking', ChefHat], ['bazar', ShoppingBasket], ['garbage', Trash2]]
const ICONS = { bazar: ShoppingBasket, electricity: Zap, water: Droplet, establishment: Wheat, other: Receipt }

function greeting() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()))
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

export default function Home({ me, go }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const today = indiaDate()

  const load = useCallback(async () => {
    const month = thisMonth()
    const [start, end] = range(month)
    const from = me.messes.carry_from
    const since = from && start >= from ? from : start
    const args = { m: me.mess_id, mon: start }
    const q = await Promise.all([
      supabase.from('meals').select('*').eq('member_id', me.id).eq('meal_date', today),
      supabase.rpc('hisab', args),
      supabase.rpc('opening', args),
      supabase.from('expenses').select('*').eq('mess_id', me.mess_id)
        .gte('spent_on', since).lte('spent_on', end).order('spent_on', { ascending: false }),
      supabase.from('deposits').select('amount').eq('mess_id', me.mess_id).eq('approved', true)
        .gte('paid_on', since).lte('paid_on', end),
      supabase.from('members').select('id, name').eq('mess_id', me.mess_id),
      ...DUTIES.map(([duty]) => supabase.rpc('current_turn', { m: me.mess_id, duty })),
    ])
    const failed = q.find((r) => r.error)
    if (failed) return setError(failed.error.message)
    const [meals, hisab, opening, expenses, deposits, members, ...turns] = q.map((r) => r.data)
    const total = (list) => list.reduce((n, x) => n + Number(x.amount), 0)
    const mine = (list, key) => Number(list.find((r) => r.member_id === me.id)?.[key] ?? 0)
    setData({
      meals, members, turns,
      balance: mine(hisab, 'balance') + mine(opening, 'amount'),
      fund: total(deposits) - total(expenses.filter((x) => x.approved && !x.paid_by)),
      recent: expenses.filter((x) => x.approved).slice(0, 3),
    })
  }, [me, today])

  useEffect(() => { load() }, [load])

  async function toggle(slot, current) {
    setBusy(true)
    const { error } = await supabase.from('meals').upsert(
      { mess_id: me.mess_id, member_id: me.id, meal_date: today, slot,
        guests: current.guests, is_on: !current.is_on },
      { onConflict: 'member_id,meal_date,slot' })
    setError(error ? error.message : '')
    await load()
    setBusy(false)
  }

  if (!data) return error ? <p className="error">{error}</p> : <p>Loading…</p>
  const { meals, members, turns, balance, fund, recent } = data

  return (
    <section>
      <h1>{greeting()}, {me.name.split(' ')[0]}!</h1>
      <p className="muted">Here's what's happening in your mess.</p>
      {error && <p className="error">{error}</p>}

      <div className="hero">
        <span>{balance < 0 ? 'You have to pay' : 'You get back'}</span>
        <strong>{rupees(Math.abs(balance))}</strong>
        <span>This month so far · {fund < 0 ? `fund short by ${rupees(-fund)}` : `fund left ${rupees(fund)}`}</span>
      </div>

      <h2>Today's meals</h2>
      <div className="pair">
        {['lunch', 'dinner'].map((slot) => {
          const row = meals.find((m) => m.slot === slot) ?? { is_on: true, guests: 0 }
          const cutoff = me.messes[`${slot}_cutoff`]
          const passed = isPast(today, cutoff)
          return (
            <article key={slot}>
              <b className="cap">{slot}</b>
              <small>{passed ? 'Cut-off passed' : `Till ${cutoff.slice(0, 5)}`}</small>
              <button className={row.is_on ? 'on' : ''} disabled={busy || passed}
                onClick={() => toggle(slot, row)}>{row.is_on ? 'ON' : 'OFF'}</button>
            </article>
          )
        })}
      </div>

      <h2>Whose turn</h2>
      {DUTIES.map(([duty, Icon], i) => (
        <button className="item" key={duty} onClick={() => go('Duties')}>
          <span className="icon"><Icon size={18} /></span>
          <span className="cap">{duty}</span>
          <b>{turns[i] === me.id ? 'You' : members.find((m) => m.id === turns[i])?.name ?? '—'}</b>
        </button>
      ))}

      <h2>Recent expenses</h2>
      {recent.length === 0 && <p className="muted">Nothing added this month.</p>}
      {recent.map((x) => {
        const Icon = ICONS[x.kind]
        return (
          <button className="item" key={x.id} onClick={() => go('Money')}>
            <span className="icon"><Icon size={18} /></span>
            <span>{x.note || x.kind}<small>{niceDate(x.spent_on)}</small></span>
            <b>{rupees(x.amount)}</b>
          </button>
        )
      })}
    </section>
  )
}
