// Sends the push notifications that are due. A database job calls it every 5 minutes.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

const WORDS: Record<string, Record<string, string>> = {
  en: { lunch: 'Lunch', dinner: 'Dinner', cooking: 'cooking', bazar: 'bazar', garbage: 'garbage', cook: 'cook', maid: 'maid', day: 'whole day', rent: 'Rent', wifi: 'Wi-Fi', electricity: 'Electricity', water: 'Water' },
  bn: { lunch: 'দুপুরের খাবার', dinner: 'রাতের খাবার', cooking: 'রান্না', bazar: 'বাজার', garbage: 'আবর্জনা', cook: 'রাঁধুনি', maid: 'কাজের দিদি', day: 'সারাদিন', rent: 'ভাড়া', wifi: 'ওয়াই-ফাই', electricity: 'বিদ্যুৎ', water: 'জল' },
}

const TEXT: Record<string, Record<string, (a: string, b: string) => string>> = {
  en: {
    cutoff: (a) => `${a} cut-off is less than an hour away`,
    turn: (a) => `It's your turn: ${a}`,
    off: (a, b) => `The ${a} is off today (${b.toLowerCase()})`,
    deposit: () => 'A payment is waiting for your approval',
    expense: () => 'A bazar entry is waiting for your approval',
    late: (a) => `A late ${a.toLowerCase()} off request is waiting for you`,
    late_yes: (a) => `${a} is now off: your late request was approved`,
    late_no: (a) => `${a}: your late request was rejected`,
    due: (a) => `Payment reminder: you have to pay ₹${a}`,
    notice: (a, b) => `${b}: ${a}`,
    sub: (a) => `A subscription payment of ₹${a} is waiting for you`,
    sub_yes: () => 'Your mess plan is renewed',
    sub_no: () => 'Your plan payment could not be matched',
    bill: (a, b) => `${a.charAt(0).toUpperCase()}${a.slice(1)} money: ₹${b} is due`,
  },
  bn: {
    cutoff: (a) => `${a}: কাট-অফের আর এক ঘণ্টাও বাকি নেই`,
    turn: (a) => `আজ আপনার পালা: ${a}`,
    off: (a, b) => `আজ ${a} আসবে না (${b})`,
    deposit: () => 'একটি পেমেন্ট আপনার অনুমোদনের অপেক্ষায়',
    expense: () => 'একটি বাজারের হিসাব আপনার অনুমোদনের অপেক্ষায়',
    late: (a) => `${a} দেরিতে বন্ধ করার একটি অনুরোধ অপেক্ষায়`,
    late_yes: (a) => `${a} বন্ধ হয়েছে: আপনার অনুরোধ অনুমোদিত`,
    late_no: (a) => `${a}: আপনার অনুরোধ বাতিল হয়েছে`,
    due: (a) => `পেমেন্ট মনে করিয়ে দেওয়া: আপনাকে ₹${a} দিতে হবে`,
    notice: (a, b) => `${b}: ${a}`,
    sub: (a) => `₹${a} সাবস্ক্রিপশন পেমেন্ট আপনার অপেক্ষায়`,
    sub_yes: () => 'আপনার মেসের প্ল্যান রিনিউ হয়েছে',
    sub_no: () => 'আপনার প্ল্যানের পেমেন্ট মেলানো যায়নি',
    bill: (a, b) => `${a}: ₹${b} বাকি`,
  },
}

Deno.serve(async (req) => {
  const { data: config, error } = await db.from('push_config').select('*').single()
  if (error) return new Response(error.message, { status: 500 })
  if (req.headers.get('x-cron-secret') !== config.secret) return new Response('No', { status: 401 })

  // the signing keys are made here on first run and never leave the database
  if (!config.vapid) {
    config.vapid = webpush.generateVAPIDKeys()
    await db.from('push_config').update({ vapid: config.vapid }).eq('id', true)
  }
  webpush.setVapidDetails('mailto:deyindrayudh2@gmail.com', config.vapid.publicKey, config.vapid.privateKey)

  const due = await db.rpc('push_due')
  if (due.error) return new Response(due.error.message, { status: 500 })

  let sent = 0, failed = 0
  for (const n of due.data) {
    // claim it first, so an overlapping run cannot send it twice
    const claim = await db.from('push_sent').insert({ member_id: n.member_id, key: n.key })
    if (claim.error) continue
    const { data: subs } = await db.from('push_subs').select('*').eq('member_id', n.member_id)
    for (const s of subs ?? []) {
      const lang = s.lang === 'bn' ? 'bn' : 'en'
      const word = (x: string) => WORDS[lang][x] ?? x ?? ''
      const [a, b] = n.code === 'notice' ? [n.a, n.b] : [word(n.a), word(n.b)]
      const body = TEXT[lang][n.code](a, b)
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ body, tag: n.key }), { TTL: 3600, urgency: 'high' })
        sent++
      } catch (e) {
        failed++
        // the phone unsubscribed or the app was removed
        if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subs').delete().eq('endpoint', s.endpoint)
        else console.error('push failed', e.statusCode, e.message)
      }
    }
  }
  return Response.json({ due: due.data.length, sent, failed })
})
