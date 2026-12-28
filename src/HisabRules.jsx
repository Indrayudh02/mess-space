import { useState } from 'react'
import { supabase } from './supabase'
import { shiftMonth, thisMonth } from './money'
import { monthName } from './report'
import { t } from './i18n'

export default function HisabRules({ me, reload }) {
  const rules = me.messes.rules
  const [separate, setSeparate] = useState(!!rules)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // a start month that was already saved stays selectable
  const months = [...new Set([rules?.from.slice(0, 7), thisMonth(), shiftMonth(thisMonth(), 1)])]
    .filter(Boolean).sort()

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    const f = new FormData(e.target)
    const next = separate ? {
      from: `${f.get('from')}-01`, fee: Number(f.get('fee')), salary: Number(f.get('salary') || 0),
      guest: f.get('guest'), leftover: f.get('leftover'),
    } : null
    const { data, error } = await supabase.from('messes').update({ rules: next }).eq('id', me.mess_id).select()
    setError(error ? error.message : data.length ? '' : t('Only the admin can change settings'))
    if (!error && data.length) { setMessage(t('Saved')); await reload() }
    setBusy(false)
  }

  return (
    <form onSubmit={save}>
      <h2>{t('Hisab rules')}</h2>
      <label>{t('How money is kept')}
        <select value={separate ? 'yes' : 'no'} onChange={(e) => setSeparate(e.target.value === 'yes')}>
          <option value="no">{t('One common pool')}</option>
          <option value="yes">{t('Meals, monthly fee and bills separately')}</option>
        </select>
      </label>
      {separate && (
        <>
          <label>{t('Starts from')}
            <select name="from" defaultValue={rules?.from.slice(0, 7) ?? shiftMonth(thisMonth(), 1)}>
              {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
          </label>
          <label>{t('Establishment fee per person each month (₹)')}
            <input name="fee" type="number" min="0" step="0.01" defaultValue={rules?.fee ?? 1250} required /></label>
          <label>{t("Cook's monthly salary (₹)")}
            <input name="salary" type="number" min="0" step="0.01" defaultValue={rules?.salary || ''} /></label>
          <small>{t('The salary is added automatically each month and split equally.')}</small>
          <label>{t('Guest meal money')}
            <select name="guest" defaultValue={rules?.guest ?? 'establishment'}>
              <option value="establishment">{t('Joins the establishment leftover')}</option>
              <option value="meals">{t('Lowers the meal rate')}</option>
            </select>
          </label>
          <label>{t('Establishment leftover')}
            <select name="leftover" defaultValue={rules?.leftover ?? 'divide'}>
              <option value="divide">{t('Divide equally at month end')}</option>
              <option value="keep">{t('Keep as mess fund')}</option>
            </select>
          </label>
        </>
      )}
      <small>{t('Closed months keep the rules they were closed with.')}</small>
      <button disabled={busy}>{t('Save rules')}</button>
      {error && <p className="error">{error}</p>}
      {message && <p className="good">{message}</p>}
    </form>
  )
}
