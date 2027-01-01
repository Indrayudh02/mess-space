import { useEffect } from 'react'
import { supabase } from './supabase'

// Calls refresh when anyone changes something in the mess, and when the app is
// brought back to the front. The connection is held only while the app is on screen.
export function useLive(refresh) {
  useEffect(() => {
    let channel, timer
    // one save can touch many rows, so wait for them to settle
    const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 700) }

    function connect() {
      if (channel || document.hidden) return
      let joined = false
      channel = supabase.channel('mess')
        .on('postgres_changes', { event: '*', schema: 'public' }, soon)
        .subscribe((status) => {
          if (status !== 'SUBSCRIBED') return
          // joining again after a dropped connection: something may have been missed
          if (joined) soon()
          joined = true
        })
    }
    function disconnect() {
      if (channel) supabase.removeChannel(channel)
      channel = null
    }
    function shown() {
      if (document.hidden) return disconnect()
      connect()
      soon()
    }

    connect()
    document.addEventListener('visibilitychange', shown)
    window.addEventListener('online', soon)
    return () => {
      clearTimeout(timer)
      disconnect()
      document.removeEventListener('visibilitychange', shown)
      window.removeEventListener('online', soon)
    }
  }, [refresh])
}
