import { useState } from 'react'
import { supabase } from './supabase'
import HisabRules from './HisabRules.jsx'
import { t } from './i18n'

export default function Settings({ me, reload }) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const mess = me.messes

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    const f = new FormData(e.target)
    const { data, error } = await supabase.from('messes').update({
      name: f.get('name').trim(), lunch_cutoff: f.get('lunch'),
      dinner_cutoff: f.get('dinner'), guest_rate: f.get('rate'), has_maid: f.get('maid') === 'on', late_off: f.get('late') === 'on',
    }).eq('id', me.mess_id).select()
    setError(error ? error.message : data.length ? '' : t('Only the admin can change settings'))
    if (!error && data.length) { setMessage(t('Saved')); await reload() }
    setBusy(false)
  }

  return (
    <section>
      <h1>{t('Settings')}</h1>
      <form onSubmit={save}>
        <label>{t('Mess name')} <input name="name" defaultValue={mess.name} required /></label>
        <label>{t('Lunch cut-off')} <input name="lunch" type="time" defaultValue={mess.lunch_cutoff.slice(0, 5)} required /></label>
        <label>{t('Dinner cut-off')} <input name="dinner" type="time" defaultValue={mess.dinner_cutoff.slice(0, 5)} required /></label>
        <label>{t('Guest meal rate (₹)')} <input name="rate" type="number" min="0" step="0.01" defaultValue={mess.guest_rate} required /></label>
        <small>{t('A new guest rate also recalculates months that are not closed.')}</small>
        <label className="check"><input name="maid" type="checkbox" defaultChecked={mess.has_maid} /> {t('Our mess also has a maid')}</label>
        <label className="check"><input name="late" type="checkbox" defaultChecked={mess.late_off} /> {t('Allow late meal-off requests (3 per member each month)')}</label>
        <small>{t('Requests close one hour after cut-off. Only the monthly manager can approve them.')}</small>
        <button disabled={busy}>{t('Save')}</button>
      </form>
      {error && <p className="error">{error}</p>}
      {message && <p className="good">{message}</p>}
      <HisabRules me={me} reload={reload} />
    </section>
  )
}
