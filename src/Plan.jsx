import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ask, niceDate } from './ui'
import { rupees } from './money'
import { t } from './i18n'

export const upiLink = (upi, payee, amount) =>
  `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(payee || 'Mess Space')}&am=${amount}&cu=INR&tn=${encodeURIComponent('Mess Space plan')}`

export default function Plan({ me, plan, reloadPlan }) {
  const [qr, setQr] = useState('')
  const [utr, setUtr] = useState('')
  const [rows, setRows] = useState([])
  const [upi, setUpi] = useState(plan?.upi ?? '')
  const [payee, setPayee] = useState(plan?.payee ?? '')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const link = plan?.upi && upiLink(plan.upi, plan.payee, plan.price)
  // the owner's own QR picture, if uploaded, is shown in place of the generated one
  const picture = plan?.qr ? supabase.storage.from('qr').getPublicUrl(plan.qr).data.publicUrl : qr

  async function upload(e) {
    const file = e.target.files[0]
    if (!file) return
    setBusy(true)
    const path = `${me.mess_id}/owner-${crypto.randomUUID()}`
    const { error } = await supabase.storage.from('qr').upload(path, file)
    if (error) { setError(error.message); setBusy(false) }
    else await run('set_owner_qr', { path }, t('Saved.'))
  }

  useEffect(() => {
    if (!link) return
    import('qrcode').then((q) => (q.default ?? q).toDataURL(link, { margin: 1, width: 480 })).then(setQr, () => setQr(''))
  }, [link])

  const loadRows = useCallback(async () => {
    if (!plan?.owner) return
    const { data, error } = await supabase.rpc('owner_payments')
    if (error) return setError(error.message)
    setRows(data)
  }, [plan?.owner])

  useEffect(() => { reloadPlan() }, [reloadPlan])
  useEffect(() => { loadRows() }, [loadRows])

  async function run(name, args, done) {
    setBusy(true)
    const { error } = await supabase.rpc(name, args)
    setError(error ? error.message : '')
    setMessage(error ? '' : done)
    if (!error) await Promise.all([reloadPlan(), loadRows()])
    setBusy(false)
    return !error
  }

  async function send(e) {
    e.preventDefault()
    if (await run('submit_payment', { m: me.mess_id, utr }, t('Sent. It will be checked, usually within a day.'))) setUtr('')
  }

  async function decide(row, ok) {
    const question = ok ? t('Have you seen {x} with this ID in your bank or UPI app?', { x: rupees(row.amount) })
      : t('Reject this payment?')
    if (await ask(question, ok ? t('Approve') : t('Reject'))) run('decide_payment', { pay: row.id, ok }, '')
  }

  if (!plan) return <section><h1>{t('Subscription')}</h1><p>{t('Loading…')}</p></section>

  return (
    <section>
      <h1>{t('Subscription')}</h1>
      <div className={`mybalance ${plan.active ? '' : 'due'}`}>
        <small>{plan.free || !plan.billing ? t('Your plan') : !plan.active ? t('Plan ended on') : plan.paid ? t('Paid until') : t('Free trial until')}</small>
        <b>{plan.free || !plan.billing ? t('Free') : niceDate(plan.until)}</b>
      </div>
      {error && <p className="error">{error}</p>}
      {message && <p className="good">{message}</p>}

      {plan.billing && !plan.free && (
        <>
          <article>
            <h2>{t('{x} a month for your mess', { x: rupees(plan.price) })}</h2>
            <p className="muted">{t('₹49 for up to 7 members, then ₹10 for each extra member. You have {n}.', { n: plan.members })}</p>
          </article>
          {plan.last?.status === 'pending' ? (
            <p className="muted">{t('Payment {utr} is waiting to be checked.', { utr: plan.last.utr })}</p>
          ) : !plan.can_pay ? (
            <p className="muted">{t('The admin or monthly manager can renew the plan.')}</p>
          ) : !plan.upi && !plan.qr ? (
            <p className="muted">{t('Payments are not set up yet.')}</p>
          ) : (
            <article>
              <h2>{t('Renew for one month')}</h2>
              {plan.last?.status === 'rejected' && <p className="error">{t('Your last payment could not be matched. Check the ID and send it again.')}</p>}
              {picture && <img className="qr" src={picture} alt={t('Payment QR')} />}
              {link ? (
                <>
                  <p><a href={link}>{t('Pay {x} with a UPI app', { x: rupees(plan.price) })}</a></p>
                  <p className="muted">UPI: {plan.upi}</p>
                </>
              ) : <p>{t('Pay {x} by scanning this QR.', { x: rupees(plan.price) })}</p>}
              <form onSubmit={send}>
                <input required minLength={8} maxLength={35} value={utr} onChange={(e) => setUtr(e.target.value)}
                  placeholder={t('UPI transaction ID (UTR)')} aria-label={t('UPI transaction ID (UTR)')} />
                <button disabled={busy}>{t('I have paid')}</button>
              </form>
            </article>
          )}
        </>
      )}

      {plan.owner && (
        <>
          <h2>{t('Owner: payments received')}</h2>
          <article>
            <form onSubmit={(e) => { e.preventDefault(); run('set_upi', { upi, name: payee }, t('Saved.')) }}>
              <input required value={upi} onChange={(e) => setUpi(e.target.value)} placeholder={t('Your UPI ID')} aria-label={t('Your UPI ID')} />
              <input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder={t('Name shown to payers')} aria-label={t('Name shown to payers')} />
              <button disabled={busy}>{t('Save')}</button>
            </form>
            <h2>{t('Payment QR')}</h2>
            {picture ? (
              <>
                <img className="qr" src={picture} alt={t('Payment QR')} />
                <p className="muted">{plan.qr ? t('Your uploaded QR. Payers see this one.') : t('Made from your UPI ID. Payers see it with their amount filled in.')}</p>
              </>
            ) : <p className="muted">{t('Save your UPI ID to make a QR, or upload your own.')}</p>}
            <label className="file">{plan.qr ? t('Change QR') : t('Upload my own QR')}
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={upload} />
            </label>
            {plan.qr && <button type="button" className="link" disabled={busy}
              onClick={() => run('set_owner_qr', { path: null }, t('Saved.'))}>{t('Remove my QR')}</button>}
          </article>
          {rows.length === 0 && <p className="muted">{t('No payments yet.')}</p>}
          {rows.map((r) => (
            <article key={r.id}>
              <b>{r.mess} · {rupees(r.amount)}</b>
              <p><small>{r.sender} · {t('{n} members', { n: r.members })} · {r.utr} · {niceDate(r.created_at.slice(0, 10))}</small></p>
              {r.status === 'pending' ? (
                <div className="pair">
                  <button disabled={busy} onClick={() => decide(r, true)}>{t('Approve')}</button>
                  <button disabled={busy} onClick={() => decide(r, false)}>{t('Reject')}</button>
                </div>
              ) : <span className={r.status === 'approved' ? 'good' : 'error'}>{t(r.status)}</span>}
            </article>
          ))}
        </>
      )}
    </section>
  )
}
