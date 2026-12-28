// All dates and cut-offs follow India time, whatever the phone says.
const ZONE = 'Asia/Kolkata'

export function indiaDate(offsetDays = 0, from = Date.now()) {
  const d = new Date(new Date(from).getTime() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(d)
}

export function isPast(date, cutoff) {
  return Date.now() >= new Date(`${date}T${cutoff}+05:30`).getTime()
}
