import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ask } from './ui'
import { indiaDate } from './dates'
import { t } from './i18n'

export default function Members({ me }) {
  const [members, setMembers] = useState([])
  const [codes, setCodes] = useState({})
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const m = await supabase.from('members').select('*')
      .eq('mess_id', me.mess_id).is('left_on', null).order('name')
    if (m.error) return setError(m.error.message)
    setMembers(m.data)
    if (me.is_admin) {
      const i = await supabase.from('invites').select('*').eq('mess_id', me.mess_id)
      if (i.error) return setError(i.error.message)
      setCodes(Object.fromEntries(i.data.map((x) => [x.member_id, x.code])))
    }
  }, [me])

  useEffect(() => { load() }, [load])

  async function add(e) {
    e.preventDefault()
    const form = e.target
    const { error } = await supabase.rpc('add_member',
      { m: me.mess_id, member_name: new FormData(form).get('name') })
    setError(error ? error.message : '')
    if (!error) form.reset()
    load()
  }

  async function remove(m) {
    if (!await ask(t('Remove {name}? Settle their hisab first. They lose access at once.', { name: m.name }), t('Remove'))) return
    // someone with no history is deleted; otherwise they are marked as left so old hisab stays
    let { error } = await supabase.from('members').delete().eq('id', m.id)
    if (error?.code === '23503') {
      ({ error } = await supabase.from('members')
        .update({ left_on: indiaDate() }).eq('id', m.id))
    }
    setError(error ? error.message : '')
    load()
  }

  return (
    <section>
      <ul>
        {members.map((m) => (
          <li key={m.id}>
            {m.name} {m.is_admin && <small>({t('admin')})</small>}
            {codes[m.id] && <small> · {t('invite code')} <code>{codes[m.id]}</code></small>}
            {me.is_admin && m.id !== me.id && (
              <button className="link" onClick={() => remove(m)}>{t('Remove')}</button>
            )}
          </li>
        ))}
      </ul>
      {me.is_admin && (
        <form onSubmit={add}>
          <input name="name" placeholder={t("New member's name")} required />
          <button>{t('Add member')}</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  )
}
