import { shiftMonth, thisMonth } from './money'

export default function MonthPicker({ month, onChange, max = thisMonth() }) {
  const label = new Date(`${month}-01T00:00:00Z`)
    .toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return (
    <div className="row">
      <button onClick={() => onChange(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
      <b>{label}</b>
      <button disabled={month >= max} onClick={() => onChange(shiftMonth(month, 1))}
        aria-label="Next month">›</button>
    </div>
  )
}
