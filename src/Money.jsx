import { Fragment, useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ask, niceDate } from './ui'
import { indiaDate } from './dates'
import { range, rupees, rulesFor, thisMonth } from './money'
import PayQr from './PayQr.jsx'
import UpiPay from './UpiPay.jsx'
import History from './History.jsx'
import { queueBazar } from './offline'
import { ShoppingBasket, Zap, Droplet, Receipt, Wheat, ChefHat } from 'lucide-react'
import MonthPicker from './MonthPicker.jsx'
import { ACCOUNTS, ITEMS, OWN, NOT_FUND, byItem, isOn } from './bills'
import { t } from './i18n'

const KINDS = ['bazar', 'establishment', 'water', 'electricity', 'salary', 'other']
// which account an expense comes out of when they are kept separately
const accountOf = (kind) => ({ bazar: 'meal', water: 'water', salary: 'cook', electricity: 'electricity' })[kind] ?? 'establishment'
const ICONS = { bazar: ShoppingBasket, electricity: Zap, water: Droplet, establishment: Wheat, salary: ChefHat, other: Receipt }

export default function Money({ me }) {
  const [month, setMonth] = useState(thisMonth())
  const [data, setData] = useState(null)
  const [kind, setKind] = useState('bazar')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState('Expenses')
  const [adding, setAdding] = useState(false)
  const [account, setAccount] = useState('meal')
  const [start, end] = range(month)

  const load = useCallback(async () => {
    const from = me.messes.carry_from
    const since = from && start >= from ? from : start
    const [m, e, d, mo, ro, du, pe, pd, cl, bi] = await Promise.all([
      supabase.from('members').select('*').eq('mess_id', me.mess_id).order('name'),
      supabase.from('expenses').select('*, expense_shares(member_id)').eq('mess_id', me.mess_id)
        .gte('spent_on', start).lte('spent_on', end).order('spent_on', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('deposits').select('*').eq('mess_id', me.mess_id)
        .gte('paid_on', start).lte('paid_on', end).order('paid_on', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('months').select('manager_id').eq('mess_id', me.mess_id)
        .eq('month', start).maybeSingle(),
      supabase.rpc('current_turn', { m: me.mess_id, duty: 'bazar' }),
      supabase.from('duty_done').select('done_on').eq('mess_id', me.mess_id)
        .eq('member_id', me.id).eq('kind', 'bazar').eq('done_on', indiaDate()),
      supabase.from('expenses').select('amount').eq('mess_id', me.mess_id).eq('approved', true).is('paid_by', null)
        .gte('spent_on', since).lt('spent_on', start),
      supabase.from('deposits').select('amount').eq('mess_id', me.mess_id).eq('approved', true)
        .gte('paid_on', since).lt('paid_on', start).not('account', 'in', NOT_FUND),
      supabase.from('closed_months').select('month').eq('mess_id', me.mess_id).eq('month', start),
      supabase.from('bill_items').select('*').eq('mess_id', me.mess_id),
    ])
    const failed = m.error || e.error || d.error || mo.error || ro.error || du.error || pe.error || pd.error || cl.error || bi.error
    if (failed) return setError(failed.message)
    const today = indiaDate()
    const myDays = today.startsWith(month) && (ro.data === me.id || du.data.length > 0) ? [today] : []
    const total = (list) => list.reduce((n, x) => n + Number(x.amount), 0)
    setData({ carried: total(pd.data) - total(pe.data), start, members: m.data, expenses: e.data, deposits: d.data,
      items: byItem(bi.data), bazarDays: cl.data.length ? [] : myDays, closed: cl.data.length > 0,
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
    setError(error ? t(error.message) : '')
    await load()
    setBusy(false)
    return !error
  }

  async function addExpense(e) {
    e.preventDefault()
    const form = e.target
    const f = new FormData(form)
    const type = data.isManager ? kind : 'bazar'
    const pooled = type === 'bazar' || (rulesFor(me.messes, month) && accountOf(type) === 'establishment')
    const shares = pooled ? [] : f.getAll('share')
    if (!pooled && shares.length === 0) return setError(t('Choose who shares this'))
    const everyone = shares.length === form.querySelectorAll('[name=share]').length
    const row = {
      id: crypto.randomUUID(), mess_id: me.mess_id, created_by: me.id, kind: type,
      spent_on: f.get('date'), amount: f.get('amount'),
      note: f.get('note') || null, paid_by: f.get('paid_by') || null,
    }
    if (!navigator.onLine) {
      if (type !== 'bazar') return setError(t('Only bazar can be added while offline'))
      queueBazar(row)
      form.reset()
      setError('')
      return setAdding(false)
    }
    const ok = await run(async () => {
      const res = await supabase.from('expenses').insert(row).select().single()
      if (res.error || pooled || everyone) return res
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
    const into = rules ? chosen : 'meal'
    const ok = await run(() => supabase.from('deposits').insert({
      mess_id: me.mess_id,
      member_id: f.get('member') ?? me.id,
      amount: f.get('amount'), paid_on: f.get('date'),
      txn_ref: f.get('ref') || null, approved: canApprove(into), account: into,
    }))
    if (ok) { form.reset(); setAdding(false) }
  }

  const remove = async (table, id) => {
    if (await ask(t('Delete this entry?'), t('Delete'))) run(() => supabase.from(table).delete().eq('id', id))
  }

  const picker = <MonthPicker month={month} onChange={(m) => { setData(null); setMonth(m) }} />
  if (!data || data.start !== start) return <section>{picker}{error ? <p className="error">{error}</p> : <p>{t('Loading…')}</p>}</section>

  const { members, expenses, deposits, isManager, bazarDays, carried, closed, items } = data
  const name = (id) => members.find((m) => m.id === id)?.name ?? t('Unknown')
  const current = members.filter((m) => m.joined_on <= end && (!m.left_on || m.left_on >= start))
  const sum = (list) => list.reduce((n, x) => n + Number(x.amount), 0)
  const fund = carried + sum(deposits.filter((d) => d.approved && !OWN.includes(d.account))) - sum(expenses.filter((x) => x.approved && !x.paid_by))
  const rules = rulesFor(me.messes, month)
  const accounts = rules && ['meal', 'establishment', 'water'].map((key) => ({
    key,
    got: sum(deposits.filter((d) => d.approved && d.account === key)),
    spent: sum(expenses.filter((x) => x.approved && !x.paid_by && accountOf(x.kind) === key)),
  }))
  // rent and the other collected bills are approved by their collector, the rest by the manager
  const canApprove = (key) => (rules && OWN.includes(key) ? me.is_admin || items[key]?.collector_id === me.id : isManager)
  const payable = ['meal', 'establishment', ...Object.keys(ITEMS).filter((key) => isOn(items, key))]
  const recordable = rules ? payable.filter(canApprove) : isManager ? ['meal'] : []
  const choices = view === 'Deposits' ? recordable : payable
  const chosen = choices.includes(account) ? account : choices[0] ?? 'meal'
  const today = indiaDate()
  const defaultDate = today.startsWith(month) ? today : end

  const expenseItems = expenses.map((x) => {
    const Icon = ICONS[x.kind]
    const who = x.expense_shares.map((s) => name(s.member_id))
    const source = x.paid_by ? t('paid by {name}', { name: name(x.paid_by) }) : t('from fund')
    const split = x.kind === 'bazar' ? t('By meals') : rules && accountOf(x.kind) === 'establishment' ? t('From establishment') : who.length ? t('{n} people', { n: who.length }) : t('Everyone')
    return {
      id: x.id, date: x.spent_on, amount: x.amount, icon: <Icon size={18} />,
      title: x.note || t(x.kind), sub: `${split} · ${source}`,
      by: t('Added by {name}', { name: x.created_by === me.id ? t('you') : name(x.created_by) }),
      details: [t('Type: {kind}', { kind: t(x.kind) }),
        who.length ? t('Shared by {names}', { names: who.join(', ') }) : x.kind === 'bazar' ? t('Shared by meals eaten') : t('Shared by everyone')],
      tag: x.approved ? '' : t('Pending'),
      actions: isManager && !closed && (
        <>
          <button className="danger" disabled={busy} onClick={() => remove('expenses', x.id)}>
            {x.approved ? t('Delete') : t('Reject')}
          </button>
          {!x.approved && (
            <button className="on" disabled={busy} onClick={() => run(() =>
              supabase.from('expenses').update({ approved: true }).eq('id', x.id))}>{t('Approve')}</button>
          )}
        </>
      ),
    }
  })
  const depositItems = deposits.map((d) => ({
    id: d.id, date: d.paid_on, amount: d.amount,
    icon: name(d.member_id).split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
    title: name(d.member_id), sub: [rules && t(ACCOUNTS[d.account]), d.approved ? t('Received') : t('Waiting for approval')].filter(Boolean).join(' · '),
    tag: d.approved ? '' : t('Pending'),
    details: [d.txn_ref ? t('Transaction ID: {id}', { id: d.txn_ref }) : t('No transaction ID')],
    actions: canApprove(d.account) && !closed && (
      <>
        <button className="danger" disabled={busy} onClick={() => remove('deposits', d.id)}>{t('Delete')}</button>
        {!d.approved && (
          <button className="on" disabled={busy} onClick={() => run(() =>
            supabase.from('deposits').update({ approved: true }).eq('id', d.id))}>{t('Approve')}</button>
        )}
      </>
    ),
  }))
  const canAddExpense = !closed && (isManager || bazarDays.length > 0)
  const accountPicker = (
    <label>{t('This money is for')}
      <select value={chosen} onChange={(e) => setAccount(e.target.value)}>
        {choices.map((key) => <option key={key} value={key}>{t(ACCOUNTS[key])}</option>)}
      </select>
    </label>
  )
  const depositForm = (
      <form key={`d${month}`} onSubmit={addDeposit}>
        <h2>{view === 'Deposits' ? t('Record money received') : t("I've paid")}</h2>
        {view === 'Deposits' && (
          <select name="member" defaultValue={me.id}>
            {current.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
        {rules && view === 'Deposits' && accountPicker}
        <input name="amount" type="number" min="1" step="0.01" placeholder={t('Amount (₹)')} required />
        <input name="date" type="date" min={start} max={end} defaultValue={defaultDate} required />
        <input name="ref" placeholder={t('UPI transaction ID (optional)')} />
        <button disabled={busy}>{view === 'Deposits' ? t('Add deposit') : canApprove(rules ? chosen : 'meal') ? t('Add my payment') : t('Send for approval')}</button>
      </form>
  )
  const addButton = (label) => (
    <button className="add" onClick={() => setAdding(!adding)}>{adding ? t('Close') : `+ ${label}`}</button>
  )

  return (
    <section>
      {picker}
      {error && <p className="error">{error}</p>}
      {closed && <p className="offline">{t('This month is closed. Entries are locked.')}</p>}
      <article>
        <h2 className={fund < 0 ? 'error' : ''}>
          {fund < 0 ? t('Fund short by {x}', { x: rupees(-fund) }) : t('Fund left: {x}', { x: rupees(fund) })}
        </h2>
        <small>{carried !== 0 ? t('Includes {x} from earlier months', { x: rupees(carried) }) : t('Approved deposits minus spending from the fund')}</small>
        {accounts && (
          <dl>
            {accounts.map((a) => (
              <Fragment key={a.key}>
                <dt>{t(ACCOUNTS[a.key])}</dt>
                <dd>{t('{got} in, {spent} spent', { got: rupees(a.got), spent: rupees(a.spent) })}</dd>
              </Fragment>
            ))}
          </dl>
        )}
      </article>
      <div className="tabs">
        {['Expenses', 'Deposits', 'Pay'].map((v) => (
          <button key={v} className={view === v ? 'on' : ''}
            onClick={() => { setView(v); setAdding(false); setError('') }}>{t(v)}</button>
        ))}
      </div>

      {view === 'Expenses' && (
        <>
          {canAddExpense && addButton(isManager ? t('Add expense') : t('Add bazar'))}
          {adding && (
            <>
      {isManager && (
        <form key={`e${month}`} onSubmit={addExpense}>
          <h2>{t('Add expense')}</h2>
          <input name="note" placeholder={t('What was bought?')} />
          <input name="amount" type="number" min="1" step="0.01" placeholder={t('Amount (₹)')} required />
          <input name="date" type="date" min={start} max={end} defaultValue={defaultDate} required />
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.filter((k) => !rules || (k !== 'electricity' && k !== 'salary')).map((k) => <option key={k} value={k}>{t(k)}</option>)}
          </select>
          <select name="paid_by">
            <option value="">{t('Paid from mess fund')}</option>
            {current.map((m) => <option key={m.id} value={m.id}>{t('Paid by {name} (own money)', { name: m.name })}</option>)}
          </select>
          {kind !== 'bazar' && !(rules && accountOf(kind) === 'establishment') && (
            <fieldset>
              <legend>{t('Shared by')}</legend>
              {current.map((m) => (
                <label key={m.id}><input type="checkbox" name="share" value={m.id} defaultChecked /> {m.name}</label>
              ))}
            </fieldset>
          )}
          <button disabled={busy}>{t('Add expense')}</button>
        </form>
      )}
      {!isManager && bazarDays.length > 0 && (
        <form key={`b${month}`} onSubmit={addExpense}>
          <h2>{t('Add your bazar')}</h2>
          <input name="note" placeholder={t('What was bought?')} />
          <input name="amount" type="number" min="1" step="0.01" placeholder={t('Amount (₹)')} required />
          <select name="date" defaultValue={bazarDays[0]}>
            {bazarDays.map((d) => <option key={d} value={d}>{niceDate(d)}</option>)}
          </select>
          <select name="paid_by">
            <option value="">{t('Paid from mess fund')}</option>
            <option value={me.id}>{t('Paid from my own money')}</option>
          </select>
          <small>{t('It counts after the manager approves it.')}</small>
          <button disabled={busy}>{t('Send for approval')}</button>
        </form>
      )}
            </>
          )}
      <h2>{t('Expenses')}: {rupees(sum(expenses.filter((x) => x.approved)))}</h2>
      <History items={expenseItems} empty={t('No bazar yet. Shobai ki hawa kheye ache?')} />
        </>
      )}

      {view === 'Deposits' && (
        <>
          {recordable.length > 0 && !closed && addButton(t('Record money received'))}
          {recordable.length > 0 && !closed && adding && depositForm}
      <h2>{t('Deposits')}</h2>
      <History items={depositItems} empty={t('No deposits this month.')} />
        </>
      )}

      {view === 'Pay' && (
        <>
          {rules && <article>{accountPicker}</article>}
          <UpiPay me={me} isManager={isManager} account={rules ? chosen : 'meal'} />
          {!(rules && OWN.includes(chosen)) && <PayQr me={me} isManager={isManager} />}
          {!closed && depositForm}
        </>
      )}
    </section>
  )
}
