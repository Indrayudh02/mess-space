import { createClient } from '@supabase/supabase-js'

// read this before Supabase clears the link from the address bar
export const openedFromReset = window.location.hash.includes('type=recovery')

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY,
)
