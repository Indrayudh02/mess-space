import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ask, niceDate } from './ui'
import { indiaDate } from './dates'
import { range, rupees, thisMonth } from './money'
import PayQr from './PayQr.jsx'
import History from './History.jsx'
import { queueBazar } from './offline'
import { ShoppingBasket, Zap, Droplet, Receipt, Wheat } from 'lucide-react'
import MonthPicker from './MonthPicker.jsx'

const KINDS = ['bazar', 'establishment', 'water', 'electricity', 'other']
const ICONS = { bazar: ShoppingBasket, electricity: Zap, water: Droplet, establishment: Wheat, other: Receipt }

export default function Money({ me }) {
  const [month, setMonth] = useState(thisMonth())
  const [data, setData] = useState(null)
  const [kind, setKind] = useState('bazar')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState('Expenses')
  const [adding, setAdding] = useState(false)
  const [start, end] = range(month)

  const load = useCallback(async () => {
    const from = me.messes.carry_from
    const since = from && start >= from ? from : start
    const [m, e, d, mo, ro, du, pe, pd] = await Promise.all([
      supabase.from('members').select('*').eq('mess_id', me.mess_id).order('name'),
      supabase.from('expenses').select('*, expense_shares(member_id)').eq('mess_id', me.mess_id)
        .gte('spent_on', start).lte('spent_on', end).order('spent_on', { ascending: false }),
      supabase.from('deposits').select('*').eq('mess_id', me.mess_id)
        .gte('paid_on', start).lte('paid_on', end).order('paid_on', { ascending: false }),
      supabase.from('months').select('manager_id').eq('mess_id', me.mess_id)
        .eq('month', start).maybeSingle(),
      supabase.rpc('current_turn', { m: me.mess_id, duty: 'bazar' }),
      supabase.from('duty_done').select('done_on').eq('mess_id', me.mess_id)
        .eq('member_id', me.id).eq('kind', 'bazar').eq('done_on', indiaDate()),
      supabase.from('expenses').select('amount').eq('mess_id', me.mess_id).eq('approved', true).is('paid_by', null)
        .gte('spent_on', since).lt('spent_on', start),
      supabase.from('deposits').select('amount').eq('mess_id', me.mess_id).eq('approved', true)
        .gte('paid_on', since).lt('paid_on', start),
    ])
    const failed = m.error || e.error || d.error || mo.error || ro.error || du.error || pe.error || pd.error
    if (failed) return setError(failed.message)
    const today = indiaDate()
    const myDays = today.startsWith(month) && (ro.data === me.id || du.data.length > 0) ? [today] : []
    const total = (list) => list.reduce((n, x) => n + Number(x.amount), 0)
    setData({ carried: total(pd.data) - total(pe.data), start, members: m.data, expenses: e.data, deposits: d.data,
      bazarDays: myDays,
      isManager: me.is_admin || mo.data?.manager_id === me.id })
  }, [me, month, start, end])

  useEffect(() => {
    load()
    window.addEventListener('outbox-sent', load)
    return () => window.removeEventListener('outbox-sent', load)
  }, [load])

  async function run(action) {
    setBusy(true)
    const { error } = await action()
    setError(error ? error.message : '')
    await load()
    setBusy(false)
    return !error
  }

  async function addExpense(e) {
    e.preventDefault()
    const form = e.target
    const f = new FormData(form)
    const type = data.isManager ? kind : 'bazar'
    const shares = type === 'bazar' ? [] : f.getAll('share')
    if (type !== 'bazar' && shares.length === 0) return setError('Choose who shares this')
    const everyone = shares.length === form.querySelectorAll('[name=share]').length
    const row = {
      id: crypto.randomUUID(), mess_id: me.mess_id, created_by: me.id, kind: type,
      spent_on: f.get('date'), amount: f.get('amount'),
      note: f.get('note') || null, paid_by: f.get('paid_by') || null,
    }
    if (!navigator.onLine) {
      if (type !== 'bazar') return setError('Only bazar can be added while offline')
      queueBazar(row)
      form.reset()
      setError('')
      return setAdding(false)
    }
    const ok = await run(async () => {
      const res = await supabase.from('expenses').insert(row).select().single()
      if (res.error || type === 'bazar' || everyone) return res
      const extra = await supabase.from('expense_shares').insert(
        shares.map((id) => ({ mess_id: me.mess_id, expense_id: res.data.id, member_id: id })))
      // don't leave an expense behind that is split the wrong way
      if (extra.error) await supabase.from('expenses').delete().eq('id', res.data.id)
      return extra
    })
    if (ok) { form.reset(); setAdding(false) }
  }

  async function addDeposit(e) {
    e.preventDefault()
    const form = e.target
    const f = new FormData(form)
    const ok = await run(() => supabase.from('deposits').insert({
      mess_id: me.mess_id,
      member_id: f.get('member') ?? me.id,
      amount: f.get('amount'), paid_on: f.get('date'),
      txn_ref: f.get('ref') || null, approved: data.isManager,
    }))
    if (ok) { form.reset(); setAdding(false) }
  }

  const remove = async (table, id) => {
    if (await ask('Delete this entry?', 'Delete')) run(() => supabase.from(table).delete().eq('id', id))
  }

  const picker = <MonthPicker month={month} onChange={(m) => { setData(null); setMonth(m) }} />
  if (!data || data.start !== start) return <section>{picker}{error ? <p className="error">{error}</p> : <p>Loading…</p>}</section>

  const { members, expenses, deposits, isManager, bazarDays, carried } = data
  const name = (id) => members.find((m) => m.id === id)?.name ?? 'Unknown'
  const current = members.filter((m) => m.joined_on <= end && (!m.left_on || m.left_on >= start))
  const sum = (list) => list.reduce((n, x) => n + Number(x.amount), 0)
  const fund = carried + sum(deposits.filter((d) => d.approved)) - sum(expenses.filter((x) => x.approved && !x.paid_by))
  const today = indiaDate()
  const defaultDate = today.startsWith(month) ? today : end

  const expenseItems = expenses.map((x) => {
    const Icon = ICONS[x.kind]
    const who = x.expense_shares.map((s) => name(s.member_id))
    const source = x.paid_by ? `paid by ${name(x.paid_by)}` : 'from fund'
    const split = x.kind === 'bazar' ? 'By meals' : who.length ? `${who.length} people` : 'Everyone'
    return {
      id: x.id, date: x.spent_on, amount: x.amount, icon: <Icon size={18} />,
      title: x.note || x.kind, sub: `${split} · ${source}`,
      by: `Added by ${x.created_by === me.id ? 'you' : name(x.created_by)}`,
      details: [`Type: ${x.kind}`,
        who.length ? `Shared by ${who.join(', ')}` : x.kind === 'bazar' ? 'Shared by meals eaten' : 'Shared by everyone'],
      tag: x.approved ? '' : 'Pending',
      actions: isManager && (
        <>
          <button className="danger" disabled={busy} onClick={() => remove('expenses', x.id)}>
            {x.approved ? 'Delete' : 'Reject'}
          </button>
          {!x.approved && (
            <button className="on" disabled={busy} onClick={() => run(() =>
              supabase.from('expenses').update({ approved: true }).eq('id', x.id))}>Approve</button>
          )}
        </>
      ),
    }
  })
  const depositItems = deposits.map((d) => ({
    id: d.id, date: d.paid_on, amount: d.amount,
    icon: name(d.member_id).split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
    title: name(d.member_id), sub: d.approved ? 'Received' : 'Waiting for approval',
    tag: d.approved ? '' : 'Pending',
    details: [d.txn_ref ? `Transaction ID: ${d.txn_ref}` : 'No transaction ID'],
    actions: isManager && (
      <>
        <button className="danger" disabled={busy} onClick={() => remove('deposits', d.id)}>Delete</button>
        {!d.approved && (
          <button className="on" disabled={busy} onClick={() => run(() =>
            supabase.from('deposits').update({ approved: true }).eq('id', d.id))}>Approve</button>
        )}
      </>
    ),
  }))
  const canAddExpense = isManager || bazarDays.length > 0
  const depositForm = (
      <form key={`d${month}`} onSubmit={addDeposit}>
        <h2>{view === 'Deposits' ? 'Record money received' : "I've paid"}</h2>
        {isManager && view === 'Deposits' && (
          <select name="member" defaultValue={me.id}>
            {current.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
        <input name="amount" type="number" min="1" step="0.01" placeholder="Amount (₹)" required />
        <input name="date" type="date" min={start} max={end} defaultValue={defaultDate} required />
        <input name="ref" placeholder="UPI transaction ID (optional)" />
        <button disabled={busy}>{view === 'Deposits' ? 'Add deposit' : isManager ? 'Add my payment' : 'Send for approval'}</button>
      </form>
  )
  const addButton = (label) => (
    <button className="add" onClick={() => setAdding(!adding)}>{adding ? 'Close' : `+ ${label}`}</button>
  )

  return (
    <section>
      {picker}
      {error && <p className="error">{error}</p>}
      <article>
        <h2 className={fund < 0 ? 'error' : ''}>
          {fund < 0 ? `Fund short by ${rupees(-fund)}` : `Fund left: ${rupees(fund)}`}
        </h2>
        <small>{carried !== 0 ? `Includes ${rupees(carried)} from earlier months` : 'Approved deposits minus spending from the fund'}</small>
      </article>
      <div className="tabs">
        {['Expenses', 'Deposits', 'Pay'].map((v) => (
          <button key={v} className={view === v ? 'on' : ''}
            onClick={() => { setView(v); setAdding(false); setError('') }}>{v}</button>
        ))}
      </div>

      {view === 'Expenses' && (
        <>
          {canAddExpense && addButton(isManager ? 'Add expense' : 'Add bazar')}
          {adding && (
            <>
      {isManager && (
        <form key={`e${month}`} onSubmit={addExpense}>
          <h2>Add expense</h2>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
          <input name="amount" type="number" min="1" step="0.01" placeholder="Amount (₹)" required />
          <input name="date" type="date" min={start} max={end} defaultValue={defaultDate} required />
          <input name="note" placeholder="What was bought?" />
          <select name="paid_by">
            <option value="">Paid from mess fund</option>
            {current.map((m) => <option key={m.id} value={m.id}>Paid by {m.name} (own money)</option>)}
          </select>
          {kind !== 'bazar' && (
            <fieldset>
              <legend>Shared by</legend>
              {current.map((m) => (
                <label key={m.id}><input type="checkbox" name="share" value={m.id} defaultChecked /> {m.name}</label>
              ))}
            </fieldset>
          )}
          <button disabled={busy}>Add expense</button>
        </form>
      )}
      {!isManager && bazarDays.length > 0 && (
        <form key={`b${month}`} onSubmit={addExpense}>
          <h2>Add your bazar</h2>
          <select name="date" defaultValue={bazarDays[0]}>
            {bazarDays.map((d) => <option key={d} value={d}>{niceDate(d)}</option>)}
          </select>
          <input name="amount" type="number" min="1" step="0.01" placeholder="Amount (₹)" required />
          <input name="note" placeholder="What was bought?" />
          <select name="paid_by">
            <option value="">Paid from mess fund</option>
            <option value={me.id}>Paid from my own money</option>
          </select>
          <small>It counts after the manager approves it.</small>
          <button disabled={busy}>Send for approval</button>
        </form>
      )}
            </>
          )}
      <h2>Expenses: {rupees(sum(expenses.filter((x) => x.approved)))}</h2>
      <History items={expenseItems} empty="No expenses this month." />
        </>
      )}

      {view === 'Deposits' && (
        <>
          {isManager && addButton('Record money received')}
          {isManager && adding && depositForm}
      <h2>Deposits</h2>
      <History items={depositItems} empty="No deposits this month." />
        </>
      )}

      {view === 'Pay' && (
        <>
          <PayQr me={me} isManager={isManager} />
          {depositForm}
        </>
      )}
    </section>
  )
}
