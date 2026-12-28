import { supabase } from './supabase'
import { lang } from './i18n'

export const pushSupported = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window

const bytes = (base64) => Uint8Array.from(
  atob(base64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

// tells the server where to reach this phone
export async function subscribe(me) {
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const { data: key, error } = await supabase.rpc('push_key')
    if (error || !key) throw error ?? new Error('No key')
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
  }
  const { keys } = sub.toJSON()
  const { error } = await supabase.rpc('save_push',
    { m: me.mess_id, endpoint: sub.endpoint, p256dh: keys.p256dh, auth: keys.auth, lang })
  if (error) throw error
}

// a logged-out phone must stop getting this person's notifications
export async function signOut(options) {
  try {
    const reg = pushSupported && await navigator.serviceWorker.getRegistration()
    const sub = reg && await reg.pushManager.getSubscription()
    if (sub) {
      await supabase.rpc('delete_push', { sub: sub.endpoint })
      await sub.unsubscribe()
    }
  } catch { /* log out anyway */ }
  return supabase.auth.signOut(options)
}
