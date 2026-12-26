import { useState } from 'react'
import { supabase } from './supabase'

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
      dinner_cutoff: f.get('dinner'), guest_rate: f.get('rate'),
    }).eq('id', me.mess_id).select()
    setError(error ? error.message : data.length ? '' : 'Only the admin can change settings')
    if (!error && data.length) { setMessage('Saved'); await reload() }
    setBusy(false)
  }

  return (
    <section>
      <h1>Settings</h1>
      <form onSubmit={save}>
        <label>Mess name <input name="name" defaultValue={mess.name} required /></label>
        <label>Lunch cut-off <input name="lunch" type="time" defaultValue={mess.lunch_cutoff.slice(0, 5)} required /></label>
        <label>Dinner cut-off <input name="dinner" type="time" defaultValue={mess.dinner_cutoff.slice(0, 5)} required /></label>
        <label>Guest meal rate (₹) <input name="rate" type="number" min="0" step="0.01" defaultValue={mess.guest_rate} required /></label>
        <small>A new guest rate also recalculates earlier months.</small>
        <button disabled={busy}>Save</button>
      </form>
      {error && <p className="error">{error}</p>}
      {message && <p className="good">{message}</p>}
    </section>
  )
}
