import { useEffect, useState } from 'react'
import { Smartphone, Copy } from 'lucide-react'
import { supabase } from './supabase'
import { range, rupees, thisMonth } from './money'
import { UPI_ID, upiLink, onPhone } from './upi'
import { ACCOUNTS, OWN, byItem } from './bills'
import { t } from './i18n'

// Pay from a UPI app. Rent and the other collected bills go to their own collector,
// everything else to the mess UPI ID that the manager set.
export default function UpiPay({ me, isManager, account }) {
  const [saved, setSaved] = useState(null)
  const [id, setId] = useState(null)
  const [name, setName] = useState(null)
  const [editing, setEditing] = useState(false)
  const [amount, setAmount] = useState('')
  const [qr, setQr] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const own = !!me.messes.rules && OWN.includes(account)

  useEffect(() => {
    const args = { m: me.mess_id, mon: range(thisMonth())[0] }
    Promise.all([
      supabase.from('messes').select('upi_id, upi_name').eq('id', me.mess_id).single(),
      supabase.from('bill_items').select('*').eq('mess_id', me.mess_id),
      supabase.rpc('hisab', args),
      supabase.rpc('bill_ledger', args),
    ]).then(([mess, items, hisab, ledger]) => {
      if (mess.error) return setError(mess.error.message)
      const r = hisab.data?.find((x) => x.member_id === me.id)
      const dues = Object.fromEntries((ledger.data ?? []).filter((x) => x.member_id === me.id).map((x) => [x.item, Number(x.due)]))
      if (r?.separate) {
        dues.establishment = r.fee - r.est_paid
        dues.meal = Number(r.meal_cost) + Number(r.guest_cost) - r.meal_paid
      }
      setSaved({ mess: mess.data, items: byItem(items.data), dues })
    })
  }, [me])

  useEffect(() => { setAmount(''); setMessage('') }, [account])

  const target = saved && (own ? saved.items[account] : saved.mess)
  const note = `${me.messes.name} - ${me.name} - ${ACCOUNTS[account] ?? ''}`
  const link = target?.upi_id ? upiLink(target.upi_id, target.upi_name, Number(amount), note) : ''

  useEffect(() => {
    setQr('')
    if (!own || !link) return
    let stale = false
    import('qrcode').then((q) => (q.default ?? q).toDataURL(link, { margin: 1, width: 480 }))
      .then((url) => { if (!stale) setQr(url) }, () => {})
    return () => { stale = true }
  }, [own, link])

  // what is being typed wins over what is saved, so a refresh cannot wipe it
  const typedId = id ?? saved?.mess.upi_id ?? ''
  const typedName = name ?? saved?.mess.upi_name ?? ''

  async function save(e) {
    e.preventDefault()
    const next = { upi_id: typedId.trim() || null, upi_name: typedName.trim() || null }
    if (next.upi_id && !UPI_ID.test(next.upi_id)) return setError(t('That does not look like a UPI ID'))
    const res = await supabase.from('messes').update(next).eq('id', me.mess_id).select('id')
    if (res.error || !res.data.length) return setError(res.error?.message ?? t('Not allowed to change this'))
    setSaved({ ...saved, mess: next })
    setError('')
    setEditing(false)
    setId(null)
    setName(null)
  }

  async function copy() {
    await navigator.clipboard.writeText(target.upi_id)
    setMessage(t('UPI ID copied'))
  }

  if (!saved) return error ? <p className="error">{error}</p> : null
  if (!target?.upi_id && !own && !isManager) return null
  const due = Math.ceil(saved.dues[account] ?? 0)

  return (
    <article>
      <h2>{t('Pay with a UPI app')}</h2>
      {error && <p className="error">{error}</p>}
      {own && !target?.upi_id && <p className="muted">{t('The collector has not added a UPI ID yet.')}</p>}
      {target?.upi_id && (
        <>
          {due > 0 && (
            <div className="chips">
              <button type="button" className={Number(amount) === due ? 'on' : ''}
                onClick={() => setAmount(String(due))}>{t('Due')} {rupees(due)}</button>
            </div>
          )}
          <input type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
            placeholder={t('Amount (₹)')} aria-label={t('Amount (₹)')} />
          {!onPhone ? <p className="muted">{t('Open the app on your phone to pay from a UPI app.')}</p>
            : Number(amount) > 0 ? (
              <a className="paylink" href={link}><Smartphone size={18} /> {t('Pay {x}', { x: rupees(Number(amount)) })}</a>
            ) : <p className="muted">{t('Enter an amount to pay.')}</p>}
          {qr && <img className="qr" src={qr} alt={t('Payment QR')} />}
          <p><small>{target.upi_name ? `${target.upi_name} · ` : ''}{target.upi_id}</small></p>
          <button type="button" className="link" onClick={copy}><Copy size={14} /> {t('Copy UPI ID')}</button>
          {message && <small role="status"> {message}</small>}
          <p><small className="muted">{t('After paying, record it below so it can be approved.')}</small></p>
        </>
      )}
      {!own && isManager && (editing || !saved.mess.upi_id ? (
        <form onSubmit={save}>
          <input value={typedId} onChange={(e) => setId(e.target.value)} placeholder={t('UPI ID that receives the money')}
            aria-label={t('UPI ID that receives the money')} autoCapitalize="none" spellCheck={false} />
          <input value={typedName} maxLength={50} onChange={(e) => setName(e.target.value)}
            placeholder={t('Name on that UPI account')} aria-label={t('Name on that UPI account')} />
          <button>{t('Save')}</button>
        </form>
      ) : <button type="button" className="link" onClick={() => setEditing(true)}>{t('Change UPI ID')}</button>)}
    </article>
  )
}
