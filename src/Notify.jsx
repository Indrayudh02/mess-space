import { useEffect, useState } from 'react'
import { Bell, BellRing } from 'lucide-react'
import { supabase } from './supabase'
import { ask } from './ui'
import { indiaDate } from './dates'

const supported = 'Notification' in window && 'serviceWorker' in navigator

// show each message once per phone
function once(key, body) {
  try {
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
  } catch { return }
  navigator.serviceWorker.ready.then((r) => r.showNotification('Mess Space', { body }))
}

async function check(me) {
  const today = indiaDate()
  for (const slot of ['lunch', 'dinner']) {
    const left = new Date(`${today}T${me.messes[`${slot}_cutoff`]}+05:30`) - Date.now()
    if (left > 0 && left < 3600000) once(`cut-${today}-${slot}`, `${slot} cut-off is less than an hour away`)
  }
  for (const duty of ['cooking', 'bazar', 'garbage']) {
    const { data } = await supabase.rpc('current_turn', { m: me.mess_id, duty })
    if (data === me.id) once(`turn-${today}-${duty}`, `It's your turn: ${duty}`)
  }
  const off = await supabase.from('staff_leave').select('*')
    .eq('mess_id', me.mess_id).eq('leave_date', today)
  off.data?.forEach((x) => once(`off-${today}-${x.staff}-${x.shift}`,
    `The ${x.staff} is off today (${x.shift === 'day' ? 'whole day' : x.shift})`))
  // row security lets everyone read deposits, so pick who should be told
  const month = await supabase.from('months').select('manager_id').eq('mess_id', me.mess_id)
    .eq('month', today.slice(0, 8) + '01').maybeSingle()
  if (me.is_admin || month.data?.manager_id === me.id) {
    const paid = await supabase.from('deposits').select('id')
      .eq('mess_id', me.mess_id).eq('approved', false)
    paid.data?.forEach((d) => once(`dep-${d.id}`, 'A payment is waiting for your approval'))
    const spent = await supabase.from('expenses').select('id')
      .eq('mess_id', me.mess_id).eq('approved', false)
    spent.data?.forEach((x) => once(`exp-${x.id}`, 'A bazar entry is waiting for your approval'))
  }
}

export default function Notify({ me }) {
  const [allowed, setAllowed] = useState(supported && Notification.permission)

  useEffect(() => {
    if (allowed !== 'granted') return
    navigator.serviceWorker.register('/sw.js')
    check(me)
    const timer = setInterval(() => check(me), 60000)
    return () => clearInterval(timer)
  }, [me, allowed])

  const label = allowed === 'granted' ? 'Notifications are on'
    : allowed === 'default' ? 'Turn on notifications' : 'Notifications are blocked on this browser'

  return (
    <button className="bell" aria-label={label} title={label}
      onClick={() => (allowed === 'default'
        ? Notification.requestPermission().then(setAllowed) : ask(label, 'OK', null))}>
      {allowed === 'granted' ? <BellRing size={18} /> : <Bell size={18} />}
    </button>
  )
}
