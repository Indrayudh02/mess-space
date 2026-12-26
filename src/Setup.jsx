import { useState } from 'react'
import { supabase } from './supabase'

export default function Setup({ onDone }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(e, fn, args) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.rpc(fn, args(new FormData(e.target)))
    setBusy(false)
    if (error) setError(error.message)
    else onDone()
  }

  return (
    <>
      <form onSubmit={(e) => run(e, 'join_mess', (f) => ({ invite: f.get('code') }))}>
        <h2>Join your mess</h2>
        <input name="code" placeholder="Invite code" required />
        <button disabled={busy}>Join</button>
      </form>
      <form onSubmit={(e) => run(e, 'create_mess', (f) => ({ mess_name: f.get('mess'), my_name: f.get('name') }))}>
        <h2>Or start a new one (manager)</h2>
        <input name="mess" placeholder="Mess name" required />
        <input name="name" placeholder="Your name" required />
        <button disabled={busy}>Create mess</button>
      </form>
      {error && <p className="error">{error}</p>}
      <button className="link" onClick={() => supabase.auth.signOut()}>Log out</button>
    </>
  )
}
