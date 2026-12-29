import { useState } from 'react'
import { supabase } from './supabase'
import { t } from './i18n'

// what is being cooked for one meal; the manager writes it, everyone reads it
export default function Dish({ me, date, slot, dish, canWrite, onSaved }) {
  const [text, setText] = useState(null)
  const [error, setError] = useState('')

  async function save(e) {
    e.preventDefault()
    const row = { mess_id: me.mess_id, meal_date: date, slot }
    const { error } = text.trim()
      ? await supabase.from('daily_menu').upsert({ ...row, dish: text.trim() }, { onConflict: 'mess_id,meal_date,slot' })
      : await supabase.from('daily_menu').delete().match(row)
    if (error) return setError(error.message)
    setError('')
    await onSaved()
    setText(null)
  }

  return (
    <div className="dish">
      {text === null ? (
        <p>
          <span>🍛 {dish || <span className="muted">{t('Menu not written yet')}</span>}</span>
          {canWrite && <button type="button" className="link" onClick={() => setText(dish)}>{dish ? t('Edit') : t('Write menu')}</button>}
        </p>
      ) : (
        <form className="row" onSubmit={save}>
          <input autoFocus maxLength={120} value={text} onChange={(e) => setText(e.target.value)}
            aria-label={t('Menu')} placeholder={t('e.g. Rice, dal, egg curry')} />
          <button>{t('Save')}</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}
