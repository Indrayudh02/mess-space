import { createClient } from '@supabase/supabase-js'
import { offlineFetch } from './offline'

// the saved login, used to open the app when there is no internet
export function savedSession() {
  try {
    const ref = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]
    return JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`))
  } catch { return null }
}

// read this before Supabase clears the link from the address bar
export const openedFromReset = window.location.hash.includes('type=recovery')

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY,
  { global: { fetch: offlineFetch } },
)

// Every request asks for the login first. Offline, renewing it would retry for
// about 30 seconds, so answer with the saved one straight away.
const getSession = supabase.auth.getSession.bind(supabase.auth)
supabase.auth.getSession = () => {
  const saved = !navigator.onLine && savedSession()
  return saved ? Promise.resolve({ data: { session: saved }, error: null }) : getSession()
}
