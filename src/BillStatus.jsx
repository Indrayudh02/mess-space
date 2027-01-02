import { rupees } from './money'
import { niceDate } from './ui'
import { isOverdue } from './bills'
import { t } from './i18n'

// the pill on the right of a bill line, and the small line under its name
export function Pill({ row, today }) {
  const due = Math.round(Number(row.due))
  if (due > 0) return <em className="due">{t(isOverdue(row, today) ? '{x} overdue' : '{x} due', { x: rupees(due) })}</em>
  return <em>{due < 0 ? t('{x} extra', { x: rupees(-due) }) : t('Paid ✓')}</em>
}

export function billDetail(row) {
  const total = Number(row.charged) + Number(row.carried)
  return [
    t('{paid} paid of {fee}', { paid: rupees(Number(row.paid)), fee: rupees(total) }),
    Number(row.pending) > 0 && t('{x} waiting', { x: rupees(Number(row.pending)) }),
    Number(row.due) > 0 && row.due_date && t('by {date}', { date: niceDate(row.due_date) }),
  ].filter(Boolean).join(' · ')
}
