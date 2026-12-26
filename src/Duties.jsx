import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ask } from './ui'
import { indiaDate } from './dates'
import StaffLeave from './StaffLeave.jsx'

const KINDS = ['cooking', 'bazar', 'garbage']

function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export default function Duties({ me }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const month = indiaDate().slice(0, 8) + '01'

  const load = useCallback(async () => {
    const [m, r, d, mo, aw] = await Promise.all([
      supabase.from('members').select('*').eq('mess_id', me.mess_id).order('name'),
      supabase.from('rotations').select('*').eq('mess_id', me.mess_id),
      supabase.from('duty_done').select('*').eq('mess_id', me.mess_id)
        .order('done_at', { ascending: false }).limit(10),
      supabase.from('months').select('manager_id').eq('mess_id', me.mess_id)
        .eq('month', month).maybeSingle(),
      supabase.from('away').select('member_id').eq('mess_id', me.mess_id)
        .lte('from_date', indiaDate()).gte('to_date', indiaDate()),
    ])
    const failed = m.error || r.error || d.error || mo.error || aw.error
    if (failed) return setError(failed.message)
    setData({ members: m.data, lists: r.data, done: d.data, away: aw.data.map((x) => x.member_id), manager: mo.data?.manager_id ?? '' })
  }, [me, month])

  useEffect(() => {
    load()
    const timer = setInterval(load, 30000)
    return () => clearInterval(timer)
  }, [load])

  async function run(action) {
    setBusy(true)
    const { error } = await action()
    setError(error ? error.message : '')
    await load()
    setBusy(false)
  }

  if (!data) return error ? <p className="error">{error}</p> : <p>Loading…</p>

  const { members, lists, done, manager, away } = data
  const isManager = me.is_admin || manager === me.id
  const active = members.filter((m) => !m.left_on)
  const name = (id) => members.find((m) => m.id === id)?.name ?? 'Unknown'

  // The list from the current turn onwards, without people who have left or are away today
  const upcoming = (list) => {
    const i = list.pos % list.queue.length
    return [...list.queue.slice(i), ...list.queue.slice(0, i)]
      .filter((id) => !away.includes(id) && active.some((m) => m.id === id))
  }

  async function makeList(kind, exists) {
    if (exists && !await ask(`Shuffle the ${kind} list again?`, 'Shuffle')) return
    run(() => supabase.from('rotations').upsert(
      { mess_id: me.mess_id, kind, queue: shuffle(active.map((m) => m.id)), pos: 0 },
      { onConflict: 'mess_id,kind' }))
  }

  return (
    <section>
      {error && <p className="error">{error}</p>}
      {me.is_admin ? (
        <div className="row">
          <span>This month's manager</span>
          <select value={manager} disabled={busy} onChange={(e) => e.target.value && run(() =>
            supabase.from('months').upsert(
              { mess_id: me.mess_id, month, manager_id: e.target.value },
              { onConflict: 'mess_id,month' }))}>
            <option value="">Not chosen</option>
            {active.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
      ) : <p>This month's manager: <b>{manager ? name(manager) : 'not chosen'}</b></p>}

      {KINDS.map((kind) => {
        const list = lists.find((l) => l.kind === kind)
        const order = list ? upcoming(list) : []
        const turn = order[0]
        return (
          <article key={kind}>
            <h2 className="cap">{kind}</h2>
            {turn ? (
              <>
                <p><b>{turn === me.id ? 'Your turn!' : `${name(turn)}'s turn`}</b>
                  {order[1] && ` · next: ${name(order[1])}`}</p>
                {(turn === me.id || isManager) && (
                  <button className="on" disabled={busy} onClick={async () =>
                    await ask(`Mark ${kind} as done by ${name(turn)}?`, 'Done') &&
                    run(() => supabase.rpc('mark_done', { m: me.mess_id, duty: kind, who: turn }))}>
                    {turn === me.id ? "I've done my work" : `Mark done for ${name(turn)}`}
                  </button>
                )}
                <details>
                <summary>{turn === me.id ? 'Full list and give turn' : 'Full list'}</summary>
                <ol>
                  {order.map((id) => (
                    <li key={id}>
                      {name(id)}
                      {turn === me.id && id !== me.id && (
                        <button className="link" disabled={busy} onClick={async () =>
                          await ask(`Give your ${kind} turn to ${name(id)}? You two swap places.`, 'Swap') &&
                          run(() => supabase.rpc('give_turn', { m: me.mess_id, duty: kind, to_member: id }))}>
                          Give turn
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
                </details>
              </>
            ) : <p>{list ? 'Everyone is away.' : 'No list yet.'}</p>}
            {isManager && active.length > 0 && (
              <button disabled={busy} onClick={() => makeList(kind, !!list)}>
                {list ? 'Shuffle again' : 'Make list'}
              </button>
            )}
          </article>
        )
      })}

      {away.length > 0 && <p>Away today (skipped): {away.map(name).join(', ')}</p>}
      <StaffLeave me={me} isManager={isManager} />
      {done.length > 0 && <h2>Recently done</h2>}
      <ul>
        {done.map((d) => (
          <li key={d.id}>{name(d.member_id)} · {d.kind} <small>{new Date(d.done_at)
            .toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></li>
        ))}
      </ul>
    </section>
  )
}
