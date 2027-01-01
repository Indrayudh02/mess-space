import CountUp from './CountUp.jsx'
import { rupees } from './money'
import { locale, t } from './i18n'

// where one person's money went this month, each pot on its own so one never hides another
export default function MyMonth({ row, opening, pending, fund }) {
  const n = (key) => Number(row?.[key] ?? 0)
  const used = n('meal_cost') + n('guest_cost')
  const paid = n('paid')
  const month = new Date().toLocaleDateString(locale, { month: 'long', timeZone: 'Asia/Kolkata' })

  // what is still to pay for one pot, or what is over
  const state = (got, cost, over) => {
    const left = Math.round(got - cost)
    if (left < 0) return <em className="due">{t('{x} due', { x: rupees(-left) })}</em>
    return <em>{left > 0 ? t(over, { x: rupees(left) }) : t('Paid ✓')}</em>
  }
  const line = (label, detail, status) => (
    <li>
      <span><b>{label}</b><small>{detail}</small></span>
      {status}
    </li>
  )
  const net = n('balance') + opening

  return (
    <div className="hero month">
      <span>{t('You have paid in {month}', { month })}</span>
      <strong><CountUp value={paid} /></strong>
      <ul>
        {row?.separate ? (
          <>
            {line(t('Establishment fee'), t('{paid} paid of {fee}', { paid: rupees(n('est_paid')), fee: rupees(n('fee')) }),
              state(n('est_paid'), n('fee'), '{x} extra'))}
            {line(t('Meals'), t('{paid} paid, {used} eaten', { paid: rupees(n('meal_paid')), used: rupees(used) }),
              state(n('meal_paid'), used, '{x} left'))}
            {(n('other_share') > 0 || n('bills_paid') > 0) && line(t('Bills (cook, electricity, water)'),
              t('{paid} paid of {fee}', { paid: rupees(n('bills_paid')), fee: rupees(n('other_share')) }),
              state(n('bills_paid'), n('other_share'), '{x} extra'))}
          </>
        ) : line(t('Your share so far'), t('Meals and bills'),
          state(paid, used + n('other_share'), '{x} left'))}
        {opening !== 0 && line(opening > 0 ? t('Carried extra') : t('Carried due'), t('From earlier months'),
          <em className={opening < 0 ? 'due' : ''}>{rupees(Math.abs(opening))}</em>)}
      </ul>
      {pending > 0 && <span>{t('{x} is waiting for approval', { x: rupees(pending) })}</span>}
      <span>
        {net < 0 ? t('Overall you have to pay {x}', { x: rupees(-net) }) : t('Overall you get back {x}', { x: rupees(net) })}
        {' · '}{fund < 0 ? t('fund short by {x}', { x: rupees(-fund) }) : t('fund left {x}', { x: rupees(fund) })}
      </span>
    </div>
  )
}
