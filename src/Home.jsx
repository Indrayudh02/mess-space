import { useCallback, useEffect, useState } from 'react'
import { ShoppingBasket, Zap, Droplet, Receipt, Wheat, ChefHat, Trash2, Megaphone } from 'lucide-react'
import { supabase } from './supabase'
import { niceDate } from './ui'
import { indiaDate, isPast } from './dates'
import { range, rupees, thisMonth } from './money'
import { t } from './i18n'
import MyMonth from './MyMonth.jsx'
import BillsCard from './BillsCard.jsx'
import { NOT_FUND } from './bills'
import Plate from './Plate.jsx'
import { useLate } from './LateRequests.jsx'

const DUTIES = [['cooking', ChefHat], ['bazar', ShoppingBasket], ['garbage', Trash2]]
const ICONS = { bazar: ShoppingBasket, electricity: Zap, water: Droplet, establishment: Wheat, salary: ChefHat, other: Receipt }

// part of the day in India, with its greeting and a line to go with it
function greeting() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()))
  if (hour >= 5 && hour < 12) return [t('Good morning'), t('Shokal shokal! Is lunch on your plate today?')]
  if (hour >= 12 && hour < 17) return [t('Good afternoon'), t('Khaoa holo? Decide on dinner before the cut-off.')]
  if (hour >= 17 && hour < 22) return [t('Good evening'), t("Adda time. Here's the mess news.")]
  return [t('Still up?'), t('Raat jaga club! Sleep soon, the bazar won’t do itself.')]
}

const NUDGE = {
  cooking: 'Rannaghor is yours today, chef!',
  bazar: 'Aaj bazar e jabe? The bag is waiting.',
  garbage: 'Garbage duty calls. Nak chepe, niye jao!',
}

export default function Home({ me, go }) {
  const late = useLate(me)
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
        .gte('spent_on', since).lte('spent_on', end).order('spent_on', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('deposits').select('amount').eq('mess_id', me.mess_id).eq('approved', true)
        .gte('paid_on', since).lte('paid_on', end).not('account', 'in', NOT_FUND),
      supabase.from('members').select('id, name, joined_on, left_on').eq('mess_id', me.mess_id),
      supabase.from('meals').select('member_id, slot, is_on, guests').eq('mess_id', me.mess_id).eq('meal_date', today),
      supabase.from('daily_menu').select('slot, dish').eq('mess_id', me.mess_id).eq('meal_date', today),
      supabase.from('notices').select('id, body, member_id').eq('mess_id', me.mess_id).order('created_at', { ascending: false }).limit(2),
      supabase.from('deposits').select('amount, account').eq('member_id', me.id).eq('approved', false)
        .gte('paid_on', start).lte('paid_on', end),
      supabase.rpc('bill_ledger', args),
      ...DUTIES.map(([duty]) => supabase.rpc('current_turn', { m: me.mess_id, duty })),
    ])
    const failed = q.find((r) => r.error)
    if (failed) return setError(failed.error.message)
    const [meals, hisab, opening, expenses, deposits, members, everyone, menu, notices, waiting, ledger, ...turns] = q.map((r) => r.data)
    const total = (list) => list.reduce((n, x) => n + Number(x.amount), 0)
    const mine = (list, key) => Number(list.find((r) => r.member_id === me.id)?.[key] ?? 0)
    setData({
      meals, members, turns, menu, notices,
      // a meal counts unless it was switched off; guests are added on top
      plates: Object.fromEntries(['lunch', 'dinner'].map((slot) => [slot, members
        .filter((m) => m.joined_on <= today && (!m.left_on || m.left_on >= today))
        .reduce((n, m) => {
          const row = everyone.find((x) => x.member_id === m.id && x.slot === slot)
          return n + (row ? Number(row.is_on) + row.guests : 1)
        }, 0)])),
      row: hisab.find((r) => r.member_id === me.id),
      opening: mine(opening, 'amount'),
      pending: total(waiting.filter((x) => !['rent', 'wifi', 'cook', 'electricity'].includes(x.account))),
      bills: ledger.filter((r) => r.member_id === me.id),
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

  if (!data) return error ? <p className="error">{error}</p> : <p>{t('Loading…')}</p>
  const { meals, members, turns, row, opening, pending, bills, fund, recent, menu, notices, plates } = data
  const [hello, line] = greeting()

  return (
    <section>
      <h1>{hello}{hello.endsWith('?') ? '' : ','} {me.name.split(' ')[0]}!</h1>
      <p className="muted">{line}</p>
      {late.manager === me.id && late.rows.some((r) => r.status === 'pending') && (
        <button className="myturn" onClick={() => go('Meals')}>
          <b>{t('Late meal requests waiting: {n}', { n: late.rows.filter((r) => r.status === 'pending').length })}</b>
        </button>
      )}
      {DUTIES.map(([duty, Icon], i) => turns[i] === me.id && (
        <button className="myturn" key={duty} onClick={() => go('Duties')}><Icon size={22} /><b>{t(NUDGE[duty])}</b></button>
      ))}
      {error && <p className="error">{error}</p>}

      <MyMonth row={row} opening={opening} pending={pending} fund={fund} />
      <BillsCard rows={bills} today={today} go={go} />

      <h2>{t('Cooking today')}</h2>
      {['lunch', 'dinner'].map((slot) => (
        <button className="item" key={slot} onClick={() => go('Meals')}>
          <span className="icon"><ChefHat size={18} /></span>
          <span><span className="cap">{t(slot)}</span>
            <small>{menu.find((x) => x.slot === slot)?.dish ?? t('Menu not written yet')}</small></span>
          <b>{t('{n} meals', { n: plates[slot] })}</b>
        </button>
      ))}

      <h2>{t('Notice board')}</h2>
      {notices.map((x) => (
        <button className="item" key={x.id} onClick={() => go('Notices')}>
          <span className="icon"><Megaphone size={18} /></span>
          <span>{x.body}<small>{members.find((m) => m.id === x.member_id)?.name}</small></span>
        </button>
      ))}
      <button type="button" className="link" onClick={() => go('Notices')}>{notices.length ? t('All notices') : t('Post a notice')}</button>

      <h2>{t("Today's meals")}</h2>
      <div className="pair">
        {['lunch', 'dinner'].map((slot) => {
          const row = meals.find((m) => m.slot === slot) ?? { is_on: true, guests: 0 }
          const cutoff = me.messes[`${slot}_cutoff`]
          const passed = isPast(today, cutoff)
          return (
            <article key={slot}>
              <b className="cap">{t(slot)}</b>
              <small>{passed ? t('Cut-off passed') : t('Till {time}', { time: cutoff.slice(0, 5) })}</small>
              <Plate on={row.is_on} disabled={busy || passed} label={t(slot)}
                onClick={() => toggle(slot, row)} />
            </article>
          )
        })}
      </div>

      <h2>{t('Whose turn')}</h2>
      {DUTIES.map(([duty, Icon], i) => (
        <button className="item" key={duty} onClick={() => go('Duties')}>
          <span className="icon"><Icon size={18} /></span>
          <span className="cap">{t(duty)}</span>
          <b>{turns[i] === me.id ? t('You') : members.find((m) => m.id === turns[i])?.name ?? '—'}</b>
        </button>
      ))}

      <h2>{t('Recent expenses')}</h2>
      {recent.length === 0 && <p className="muted">{t('No bazar yet. Shobai ki hawa kheye ache?')}</p>}
      {recent.map((x) => {
        const Icon = ICONS[x.kind]
        return (
          <button className="item" key={x.id} onClick={() => go('Money')}>
            <span className="icon"><Icon size={18} /></span>
            <span>{x.note || t(x.kind)}<small>{niceDate(x.spent_on)}</small></span>
            <b>{rupees(x.amount)}</b>
          </button>
        )
      })}
    </section>
  )
}
