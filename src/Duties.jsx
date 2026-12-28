import { useCallback, useEffect, useState } from 'react'
import { ChefHat, ShoppingBasket, Trash2, Check, ListOrdered, ChevronDown, Shuffle } from 'lucide-react'
import { supabase } from './supabase'
import { ask } from './ui'
import { indiaDate } from './dates'
import StaffLeave from './StaffLeave.jsx'
import { locale } from './i18n'
import { t } from './i18n'
import { celebrate, spinWheel } from './fun'

const KINDS = ['cooking', 'bazar', 'garbage']
const ICONS = { cooking: ChefHat, bazar: ShoppingBasket, garbage: Trash2 }
const initials = (full) => full.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()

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
    return !error
  }

  if (!data) return error ? <p className="error">{error}</p> : <p>{t('Loading…')}</p>

  const { members, lists, done, manager, away } = data
  const isManager = me.is_admin || manager === me.id
  const active = members.filter((m) => !m.left_on)
  const name = (id) => members.find((m) => m.id === id)?.name ?? t('Unknown')

  // The list from the current turn onwards, without people who have left or are away today
  const upcoming = (list) => {
    const i = list.pos % list.queue.length
    return [...list.queue.slice(i), ...list.queue.slice(0, i)]
      .filter((id) => !away.includes(id) && active.some((m) => m.id === id))
  }

  async function makeList(kind, exists) {
    if (exists && !await ask(t('Shuffle the {duty} list again?', { duty: t(kind) }), t('Shuffle'))) return
    const queue = shuffle(active.map((m) => m.id))
    const saved = await run(() => supabase.from('rotations').upsert(
      { mess_id: me.mess_id, kind, queue, pos: 0 }, { onConflict: 'mess_id,kind' }))
    // the wheel stops on whoever is really first: people away today are skipped
    if (saved) await spinWheel(t(kind), queue.filter((id) => !away.includes(id)).map(name))
  }

  return (
    <section>
      {error && <p className="error">{error}</p>}
      {me.is_admin ? (
        <div className="row">
          <span>{t("This month's manager")}</span>
          <select value={manager} disabled={busy} onChange={(e) => e.target.value && run(() =>
            supabase.from('months').upsert(
              { mess_id: me.mess_id, month, manager_id: e.target.value },
              { onConflict: 'mess_id,month' }))}>
            <option value="">{t('Not chosen')}</option>
            {active.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
      ) : <p>{t("This month's manager")}: <b>{manager ? name(manager) : t('Not chosen')}</b></p>}

      {KINDS.map((kind) => {
        const list = lists.find((l) => l.kind === kind)
        const order = list ? upcoming(list) : []
        const [turn, next] = order
        const Icon = ICONS[kind]
        const mine = turn === me.id
        return (
          <article key={kind} className={`duty ${mine ? 'mine' : ''}`}>
            <h2><span className="icon"><Icon size={18} /></span><span className="cap">{t(kind)}</span></h2>
            {turn ? (
              <>
                <div className="now">
                  <span className="face">{initials(name(turn))}</span>
                  <span><small>{t('Now')}</small><b>{mine ? t('Your turn!') : name(turn)}</b></span>
                  {(mine || isManager) && (
                    <button className="on done" disabled={busy} aria-label={t('Mark done for {name}', { name: name(turn) })}
                      onClick={async () => {
                        if (!await ask(t('Mark {duty} as done by {name}?', { duty: t(kind), name: name(turn) }), t('Done'))) return
                        if (await run(() => supabase.rpc('mark_done', { m: me.mess_id, duty: kind, who: turn })))
                          celebrate(mine ? t('Shabash! Work done.') : t('Shabash, {name}!', { name: name(turn).split(' ')[0] }))
                      }}><Check size={15} /> {t('Done')}</button>
                  )}
                </div>
                {next && (
                  <div className="then">
                    <span className="face">{initials(name(next))}</span>
                    <span><small>{t('Next')}</small><b>{next === me.id ? t('You') : name(next)}</b></span>
                  </div>
                )}
                <details>
                  <summary><ListOrdered size={16} /> {mine ? t('View list and give turn') : t('View full list')}<ChevronDown size={16} className="arrow" /></summary>
                  <ol>
                    {order.map((id, i) => (
                      <li key={id}>
                        <span className="num">{i + 1}</span>
                        <span>{name(id)}</span>
                        {mine && id !== me.id && (
                          <button className="give" disabled={busy} onClick={async () =>
                            await ask(t('Give your {duty} turn to {name}? You two swap places.', { duty: t(kind), name: name(id) }), t('Swap')) &&
                            run(() => supabase.rpc('give_turn', { m: me.mess_id, duty: kind, to_member: id }))}>
                            {t('Give turn')}
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                </details>
              </>
            ) : <p>{list ? t('Everyone is away.') : t('No list yet.')}</p>}
            {isManager && active.length > 0 && (
              <button className="link shuffle" disabled={busy} onClick={() => makeList(kind, !!list)}>
                <Shuffle size={14} /> {list ? t('Shuffle again') : t('Make list')}
              </button>
            )}
          </article>
        )
      })}

      {away.length > 0 && <p>{t('Away today (skipped)')}: {away.map(name).join(', ')}</p>}
      <StaffLeave me={me} isManager={isManager} />
      {done.length > 0 && <h2>{t('Recently done')}</h2>}
      <ul>
        {done.map((d) => (
          <li key={d.id}>{name(d.member_id)} · {t(d.kind)} <small>{new Date(d.done_at)
            .toLocaleString(locale, { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></li>
        ))}
      </ul>
    </section>
  )
}
