import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { niceDate } from './ui'
import { indiaDate } from './dates'
import { t } from './i18n'

export default function Away({ me, onChange }) {
  const [list, setList] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const today = indiaDate()

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('away').select('*, members(name)')
      .eq('mess_id', me.mess_id).gte('to_date', today).is('back_at', null).order('from_date')
    if (error) setError(error.message)
    else setList(data)
  }, [me, today])

  useEffect(() => { load() }, [load])

  async function run(fn, args) {
    setBusy(true)
    const { error } = await supabase.rpc(fn, args)
    setError(error ? error.message : '')
    await load()
    onChange()
    setBusy(false)
    return !error
  }

  async function submit(e) {
    e.preventDefault()
    const form = e.target
    const f = new FormData(form)
    if (f.get('to') === f.get('from') && f.get('fromMeal') === 'dinner' && f.get('toMeal') === 'lunch') {
      return setError(t('The last meal must come after the first one'))
    }
    const ok = await run('set_away',
      { m: me.mess_id, first_day: f.get('from'), last_day: f.get('to'),
        first_slot: f.get('fromMeal'), last_slot: f.get('toMeal') })
    if (ok) form.reset()
  }

  return (
    <article>
      <h2>{t('Going away?')}</h2>
      <small>{t('Turns your meals off and skips your duty turns. Meals already past cut-off stay.')}</small>
      {error && <p className="error">{error}</p>}
      <form onSubmit={submit}>
        {[['from', 'First meal you will miss', 'lunch'], ['to', 'Last meal you will miss', 'dinner']].map(([key, label, meal]) => (
          <fieldset key={key} className="awayend">
            <legend>{t(label)}</legend>
            <input name={key} type="date" min={today} defaultValue={today} required aria-label={t(label)} />
            <select name={`${key}Meal`} defaultValue={meal} aria-label={t('Meal')}>
              <option value="lunch">{t('Lunch')}</option>
              <option value="dinner">{t('Dinner')}</option>
            </select>
          </fieldset>
        ))}
        <button disabled={busy}>{t('Mark me away')}</button>
      </form>
      {list.map((a) => (
        <div className="row" key={a.id}>
          <span>{a.members.name}: {niceDate(a.from_date)} {t(a.from_slot === 'dinner' ? 'Dinner' : 'Lunch')} – {niceDate(a.to_date)} {t(a.to_slot === 'dinner' ? 'Dinner' : 'Lunch')}</span>
          {a.member_id === me.id && (
            <button disabled={busy} onClick={() => run('end_away', { away_id: a.id })}>{t("I'm back")}</button>
          )}
        </div>
      ))}
    </article>
  )
}
