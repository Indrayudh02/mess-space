import { shiftMonth, thisMonth } from './money'
import { locale } from './i18n'
import { t } from './i18n'

export default function MonthPicker({ month, onChange, max = thisMonth() }) {
  const label = new Date(`${month}-01T00:00:00Z`)
    .toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return (
    <div className="row">
      <button onClick={() => onChange(shiftMonth(month, -1))} aria-label={t('Previous month')}>‹</button>
      <b>{label}</b>
      <button disabled={month >= max} onClick={() => onChange(shiftMonth(month, 1))}
        aria-label={t('Next month')}>›</button>
    </div>
  )
}
