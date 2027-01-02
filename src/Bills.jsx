import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { range, rupees, thisMonth } from './money'
import { indiaDate } from './dates'
import { ask } from './ui'
import { ITEMS, byItem, isOn } from './bills'
import { Pill, billDetail } from './BillStatus.jsx'
import MonthPicker from './MonthPicker.jsx'
import { t } from './i18n'

export default function Bills({ me }) {
  const [month, setMonth] = useState(thisMonth())
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [start, end] = range(month)

  const load = useCallback(async () => {
    const mine = (table) => supabase.from(table).select('*').eq('mess_id', me.mess_id)
    const q = await Promise.all([
      mine('bill_items'), mine('rent_shares'), mine('bill_charges').eq('month', start),
      mine('members').order('name'), mine('months').eq('month', `${indiaDate().slice(0, 7)}-01`),
      supabase.rpc('bill_ledger', { m: me.mess_id, mon: start }),
    ])
    const failed = q.find((r) => r.error)
    if (failed) return setError(failed.error.message)
    const [items, rent, charges, members, months, ledger] = q.map((r) => r.data)
    setData({ start, items: byItem(items), rent, charges, members, ledger,
      manager: months[0]?.manager_id === me.id })
  }, [me, start])

  useEffect(() => { load() }, [load])

  async function call(fn, args) {
    setBusy(true)
    setMessage('')
    const { error } = await supabase.rpc(fn, { m: me.mess_id, ...args })
    setError(error ? t(error.message) : '')
    if (!error) { setMessage(t('Saved')); await load() }
    setBusy(false)
    return !error
  }

  const picker = <MonthPicker month={month} onChange={(m) => { setData(null); setMessage(''); setMonth(m) }} />
  if (!me.messes.rules) return <section><h1>{t('Rent and other bills')}</h1><p className="muted">{t('The admin can switch these on under Settings, Hisab rules.')}</p></section>
  if (!data || data.start !== start) return <section>{picker}{error ? <p className="error">{error}</p> : <p>{t('Loading…')}</p>}</section>

  const { items, rent, charges, members, ledger, manager } = data
  const today = indiaDate()
  const name = (id) => members.find((m) => m.id === id)?.name ?? t('Unknown')
  const present = members.filter((m) => m.joined_on <= end && (!m.left_on || m.left_on >= start))
  const active = members.filter((m) => !m.left_on)

  return (
    <section>
      <h1>{t('Rent and other bills')}</h1>
      {picker}
      {error && <p className="error">{error}</p>}
      {message && <p className="good" role="status">{message}</p>}
      {month < me.messes.rules.from.slice(0, 7) && <p className="muted">{t('These start from a later month.')}</p>}
      {Object.entries(ITEMS).map(([item, label]) => {
        const set = items[item]
        const on = isOn(items, item)
        const manages = me.is_admin || (item === 'water' ? manager : set?.collector_id === me.id)
        if (!on && !me.is_admin) return null
        const rows = ledger.filter((r) => r.item === item &&
          [r.charged, r.carried, r.paid, r.pending].some((v) => Number(v) !== 0))
        const override = rows.find((r) => r.due_date)?.due_date ?? ''
        const splits = Object.entries(charges.filter((c) => c.item === 'electricity').reduce((all, c) => {
          (all[c.batch] ??= []).push(c)
          return all
        }, {}))

        return (
          <article key={item} className="billitem">
            <h2>{t(label)}{!on && <small> · {t('Off')}</small>}</h2>
            <p className="muted">
              {item === 'water' ? t('Paid from the mess fund and collected by the monthly manager.')
                : t('Collected by {name}', { name: set?.collector_id ? name(set.collector_id) : t('the admin') })}
              {set?.due_day ? ` · ${t('due on day {n}', { n: set.due_day })}` : ''}
            </p>
            {on && (rows.length === 0 ? <p className="muted">{t('Nothing for this month yet.')}</p> : (
              <ul>
                {rows.map((r) => (
                  <li key={r.member_id}>
                    <span><b>{r.member_id === me.id ? t('You') : name(r.member_id)}</b><small>{billDetail(r)}</small></span>
                    <Pill row={r} today={today} />
                  </li>
                ))}
              </ul>
            ))}
            {manages && (
              <details>
                <summary>{t('Set up')}</summary>
                <form key={`${item}${set?.due_day}${set?.total}${set?.collector_id}${set?.upi_id}`} onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.target)
                  call('set_bill', {
                    i: item, on_: me.is_admin ? f.get('on') === 'on' : on,
                    collector: me.is_admin ? f.get('collector') || null : set?.collector_id ?? null,
                    day: Number(f.get('day')) || null, amount: f.get('total') ? Number(f.get('total')) : null,
                    upi: f.get('upi') ?? '', upi_holder: f.get('holder') ?? '',
                  })
                }}>
                  {me.is_admin && (
                    <label className="check"><input type="checkbox" name="on" defaultChecked={on} /> {t('Our mess pays this')}</label>
                  )}
                  {me.is_admin && item !== 'water' && (
                    <label>{t('Collector')}
                      <select name="collector" defaultValue={set?.collector_id ?? ''}>
                        <option value="">{t('the admin')}</option>
                        {active.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </label>
                  )}
                  {(item === 'cook' || item === 'wifi') && (
                    <label>{t('Total for one month (₹), split equally')}
                      <input name="total" type="number" min="0" step="0.01" defaultValue={set?.total ?? ''} /></label>
                  )}
                  <label>{t('Deadline: day of every month (1 to 28)')}
                    <input name="day" type="number" min="1" max="28" defaultValue={set?.due_day ?? ''} /></label>
                  {item !== 'water' && (
                    <>
                      <label>{t('UPI ID that receives the money')}
                        <input name="upi" defaultValue={set?.upi_id ?? ''} autoCapitalize="none" spellCheck={false}
                          pattern="[A-Za-z0-9._\-]{2,}@[A-Za-z][A-Za-z0-9.\-]+" /></label>
                      <label>{t('Name on that UPI account')}
                        <input name="holder" maxLength={50} defaultValue={set?.upi_name ?? ''} /></label>
                    </>
                  )}
                  <button disabled={busy}>{t('Save')}</button>
                </form>

                <label>{t('Different deadline for this month only')}
                  <input type="date" key={override} defaultValue={override} min={start}
                    onChange={(e) => call('set_due_date', { i: item, mon: start, due_on: e.target.value || null })} />
                </label>

                {item === 'rent' && (
                  <form key={`rent${rent.map((r) => r.amount).join()}`} onSubmit={(e) => {
                    e.preventDefault()
                    call('set_rent', { shares: Object.fromEntries(new FormData(e.target)) })
                  }}>
                    <h3>{t('Rent of each member (₹ a month)')}</h3>
                    {active.map((m) => (
                      <label key={m.id}>{m.name}
                        <input name={m.id} type="number" min="0" step="0.01"
                          defaultValue={rent.find((r) => r.member_id === m.id)?.amount ?? 0} required /></label>
                    ))}
                    <button disabled={busy}>{t('Save rent')}</button>
                  </form>
                )}

                {item === 'electricity' && (
                  <form key={`split${month}`} onSubmit={async (e) => {
                    e.preventDefault()
                    const form = e.target
                    const f = new FormData(form)
                    if (await call('add_split', { mon: start, amount: Number(f.get('amount')),
                      who: f.getAll('who'), note: f.get('note') })) form.reset()
                  }}>
                    <h3>{t('Share a bill amount')}</h3>
                    <input name="amount" type="number" min="1" step="0.01" placeholder={t('Amount (₹)')} required />
                    <input name="note" maxLength={60} placeholder={t('e.g. Main bill, or AC extra')} />
                    <fieldset>
                      <legend>{t('Shared by')}</legend>
                      {present.map((m) => (
                        <label key={m.id}><input type="checkbox" name="who" value={m.id} defaultChecked /> {m.name}</label>
                      ))}
                    </fieldset>
                    <button disabled={busy}>{t('Share it')}</button>
                  </form>
                )}
                {item === 'electricity' && splits.map(([batch, list]) => (
                  <p key={batch} className="split">
                    <span>{list[0].note || t('Electricity')}: {t('{x} each for {n}', { x: rupees(Number(list[0].amount)), n: list.length })}
                      <small> ({list.map((c) => name(c.member_id)).join(', ')})</small></span>
                    <button type="button" className="link" disabled={busy} onClick={async () => {
                      if (await ask(t('Delete this entry?'), t('Delete'))) call('delete_split', { split: batch })
                    }}>{t('Delete')}</button>
                  </p>
                ))}
              </details>
            )}
          </article>
        )
      })}
    </section>
  )
}
