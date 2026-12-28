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
      .eq('mess_id', me.mess_id).gte('to_date', today).order('from_date')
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
    const ok = await run('set_away',
      { m: me.mess_id, first_day: f.get('from'), last_day: f.get('to') })
    if (ok) form.reset()
  }

  return (
    <article>
      <h2>{t('Going away?')}</h2>
      <small>{t('Turns your meals off and skips your duty turns. Meals already past cut-off stay.')}</small>
      {error && <p className="error">{error}</p>}
      <form onSubmit={submit}>
        <label>{t('From')} <input name="from" type="date" min={today} defaultValue={today} required /></label>
        <label>{t('To (last day away)')} <input name="to" type="date" min={today} defaultValue={today} required /></label>
        <button disabled={busy}>{t('Mark me away')}</button>
      </form>
      {list.map((a) => (
        <div className="row" key={a.id}>
          <span>{a.members.name}: {niceDate(a.from_date)} – {niceDate(a.to_date)}</span>
          {a.member_id === me.id && (
            <button disabled={busy} onClick={() => run('end_away', { away_id: a.id })}>{t("I'm back")}</button>
          )}
        </div>
      ))}
    </article>
  )
}
