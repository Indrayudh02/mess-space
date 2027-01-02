import { ITEMS } from './bills'
import { Pill, billDetail } from './BillStatus.jsx'
import { rupees } from './money'
import { t } from './i18n'

// the second card on Home: what is paid and due for each of the separate bills
export default function BillsCard({ rows, today, go }) {
  const shown = Object.keys(ITEMS).map((item) => rows.find((r) => r.item === item))
    .filter((r) => r && [r.charged, r.carried, r.paid, r.pending].some((v) => Number(v) !== 0))
  if (shown.length === 0) return null
  const due = shown.reduce((n, r) => n + Math.max(Math.round(Number(r.due)), 0), 0)

  return (
    <div className="hero month">
      <span>{t('Rent and other bills')}</span>
      <strong>{due > 0 ? t('{x} due', { x: rupees(due) }) : t('Paid ✓')}</strong>
      <ul>
        {shown.map((r) => (
          <li key={r.item}>
            <span><b>{t(ITEMS[r.item])}</b><small>{billDetail(r)}</small></span>
            <Pill row={r} today={today} />
          </li>
        ))}
      </ul>
      <button type="button" className="herolink" onClick={() => go('Bills')}>{t('See everyone’s bills')}</button>
    </div>
  )
}
