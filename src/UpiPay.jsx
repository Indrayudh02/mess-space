import { useEffect, useState } from 'react'
import { Smartphone, Copy } from 'lucide-react'
import { supabase } from './supabase'
import { range, rupees, thisMonth } from './money'
import { UPI_ID, upiLink, onPhone } from './upi'
import { t } from './i18n'

// pay the mess from a UPI app; the manager says which UPI ID receives it
export default function UpiPay({ me, isManager }) {
  const [saved, setSaved] = useState(null)
  const [id, setId] = useState(null)
  const [name, setName] = useState(null)
  const [editing, setEditing] = useState(false)
  const [amount, setAmount] = useState('')
  const [dues, setDues] = useState([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const args = { m: me.mess_id, mon: range(thisMonth())[0] }
    Promise.all([
      supabase.from('messes').select('upi_id, upi_name').eq('id', me.mess_id).single(),
      supabase.rpc('hisab', args),
      supabase.rpc('opening', args),
    ]).then(([mess, hisab, opening]) => {
      if (mess.error) return setError(mess.error.message)
      setSaved(mess.data)
      const r = hisab.data?.find((x) => x.member_id === me.id)
      if (!r) return
      const carried = Number(opening.data?.find((x) => x.member_id === me.id)?.amount ?? 0)
      const total = Math.ceil(-(Number(r.balance) + carried))
      const list = [
        r.separate && ['Establishment fee', Math.ceil(r.fee - r.est_paid)],
        r.separate && ['Meals', Math.ceil(Number(r.meal_cost) + Number(r.guest_cost) - r.meal_paid)],
        r.separate && ['Bills', Math.ceil(r.other_share - r.bills_paid)],
        ['Total due', total],
      ].filter((x) => x && x[1] > 0)
      setDues(list)
    })
  }, [me])

  // what is being typed wins over what is saved, so a refresh cannot wipe it
  const typedId = id ?? saved?.upi_id ?? ''
  const typedName = name ?? saved?.upi_name ?? ''

  async function save(e) {
    e.preventDefault()
    const next = { upi_id: typedId.trim() || null, upi_name: typedName.trim() || null }
    if (next.upi_id && !UPI_ID.test(next.upi_id)) return setError(t('That does not look like a UPI ID'))
    const res = await supabase.from('messes').update(next).eq('id', me.mess_id).select('id')
    if (res.error || !res.data.length) return setError(res.error?.message ?? t('Not allowed to change this'))
    setSaved(next)
    setError('')
    setEditing(false)
    setId(null)
    setName(null)
  }

  async function copy() {
    await navigator.clipboard.writeText(saved.upi_id)
    setMessage(t('UPI ID copied'))
  }

  if (!saved) return error ? <p className="error">{error}</p> : null
  if (!saved.upi_id && !isManager) return null

  return (
    <article>
      <h2>{t('Pay with a UPI app')}</h2>
      {error && <p className="error">{error}</p>}
      {saved.upi_id && (
        <>
          {dues.length > 0 && (
            <div className="chips">
              {dues.map(([label, value]) => (
                <button type="button" key={label} className={Number(amount) === value ? 'on' : ''}
                  onClick={() => setAmount(String(value))}>{t(label)} {rupees(value)}</button>
              ))}
            </div>
          )}
          <input type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
            placeholder={t('Amount (₹)')} aria-label={t('Amount (₹)')} />
          {!onPhone ? <p className="muted">{t('Open the app on your phone to pay from a UPI app.')}</p>
            : Number(amount) > 0 ? (
              <a className="paylink" href={upiLink(saved.upi_id, saved.upi_name, amount, `${me.messes.name} - ${me.name}`)}>
                <Smartphone size={18} /> {t('Pay {x}', { x: rupees(Number(amount)) })}
              </a>
            ) : <p className="muted">{t('Enter an amount to pay.')}</p>}
          <p><small>{saved.upi_name ? `${saved.upi_name} · ` : ''}{saved.upi_id}</small></p>
          <button type="button" className="link" onClick={copy}><Copy size={14} /> {t('Copy UPI ID')}</button>
          {message && <small role="status"> {message}</small>}
          <p><small className="muted">{t('After paying, record it below so the manager can approve it.')}</small></p>
        </>
      )}
      {isManager && (editing || !saved.upi_id ? (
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
