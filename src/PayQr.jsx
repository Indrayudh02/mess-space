import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { t } from './i18n'

export default function PayQr({ me, isManager }) {
  const [path, setPath] = useState(me.messes.qr_path)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setPath(me.messes.qr_path) }, [me.messes.qr_path])
  const url = path && supabase.storage.from('qr').getPublicUrl(path).data.publicUrl

  async function upload(e) {
    const file = e.target.files[0]
    if (!file) return
    setBusy(true)
    const next = `${me.mess_id}/${crypto.randomUUID()}`
    let { error } = await supabase.storage.from('qr').upload(next, file)
    if (!error) {
      const res = await supabase.from('messes').update({ qr_path: next }).eq('id', me.mess_id).select()
      error = res.error ?? (res.data.length ? null : { message: t('Not allowed to change the QR') })
    }
    setError(error ? error.message : '')
    if (!error) { setPath(next); me.messes.qr_path = next }
    setBusy(false)
  }

  return (
    <article>
      <h2>{t('Pay to the mess')}</h2>
      {error && <p className="error">{error}</p>}
      {url ? (
        <>
          <img className="qr" src={url} alt={t('Mess payment QR')} />
          <p><small>{t('Scan it, or save the image and pick it in your UPI app. Then record your payment below.')}</small></p>
          <a href={url} target="_blank" rel="noreferrer">{t('Open QR image')}</a>
        </>
      ) : <p>{t('No QR added yet.')}</p>}
      {isManager && (
        <label className="file">{busy ? t('Uploading…') : url ? t('Change QR') : t('Add QR')}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={upload} />
        </label>
      )}
    </article>
  )
}
