import { useCallback, useEffect, useState } from 'react'
import { Megaphone, Trash2 } from 'lucide-react'
import { supabase } from './supabase'
import { ask } from './ui'
import { indiaDate } from './dates'
import { locale, t } from './i18n'

const when = (at) => new Date(at).toLocaleString(locale(),
  { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })

export default function Notices({ me }) {
  const [rows, setRows] = useState(null)
  const [body, setBody] = useState('')
  const [manager, setManager] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [n, m, mo] = await Promise.all([
      supabase.from('notices').select('*').eq('mess_id', me.mess_id).order('created_at', { ascending: false }).limit(30),
      supabase.from('members').select('id, name').eq('mess_id', me.mess_id),
      supabase.from('months').select('manager_id').eq('mess_id', me.mess_id).eq('month', `${indiaDate().slice(0, 7)}-01`),
    ])
    const failed = n.error || m.error || mo.error
    if (failed) return setError(failed.message)
    setManager(me.is_admin || mo.data[0]?.manager_id === me.id)
    setRows(n.data.map((x) => ({ ...x, name: m.data.find((p) => p.id === x.member_id)?.name ?? '—' })))
  }, [me])

  useEffect(() => { load() }, [load])

  async function run(query) {
    setBusy(true)
    const { error } = await query
    setError(error ? error.message : '')
    if (!error) await load()
    setBusy(false)
    return !error
  }

  async function post(e) {
    e.preventDefault()
    if (await run(supabase.from('notices').insert({ mess_id: me.mess_id, member_id: me.id, body: body.trim() }))) setBody('')
  }

  return (
    <section>
      <h1>{t('Notice board')}</h1>
      <form onSubmit={post}>
        <textarea rows={3} maxLength={300} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder={t('e.g. No water tomorrow morning')} />
        <button disabled={busy || !body.trim()}><Megaphone size={16} /> {t('Post notice')}</button>
      </form>
      {error && <p className="error">{error}</p>}
      {!rows ? <p>{t('Loading…')}</p> : rows.length === 0 ? <p className="muted">{t('No notices yet.')}</p> : rows.map((x) => (
        <article key={x.id}>
          <p className="notice-body">{x.body}</p>
          <small>{x.name} · {when(x.created_at)}</small>
          {(manager || x.member_id === me.id) && (
            <button className="link" disabled={busy} onClick={async () => {
              if (await ask(t('Delete this notice?'), t('Delete'))) run(supabase.from('notices').delete().eq('id', x.id))
            }}><Trash2 size={14} /> {t('Delete')}</button>
          )}
        </article>
      ))}
    </section>
  )
}
