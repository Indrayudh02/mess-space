import { indiaDate } from './dates'

export const rupees = (n) => (Number(n) < 0 ? '-₹' : '₹') + Math.abs(Number(n)).toLocaleString('en-IN', { maximumFractionDigits: 2 })

export const thisMonth = () => indiaDate().slice(0, 7)

export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7)
}

export function range(month) {
  const [y, m] = month.split('-').map(Number)
  return [`${month}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)]
}

// the mess's separate-accounts rules if they apply to this month, otherwise null (one pool)
export const rulesFor = (mess, month) =>
  (mess.rules && `${month}-01` >= mess.rules.from ? mess.rules : null)
