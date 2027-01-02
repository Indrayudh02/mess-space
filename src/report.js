import { rupees } from './money'
import { niceDate } from './ui'
import { t, locale } from './i18n'

export const monthName = (month) => new Date(`${month}-01T00:00:00Z`)
  .toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })

// the message for the mess group
export function summary(mess, month, rows, closed) {
  const line = (r) => `• ${r.name}: ${rupees(Math.abs(r.balance))}`
  const pay = rows.filter((r) => r.balance < 0)
  const get = rows.filter((r) => r.balance > 0)
  return [
    `${mess} · ${t('Hisab for {month}', { month: monthName(month) })}`,
    closed ? t('Final (month closed)') : t('So far, not final'),
    `${t('Meal rate')}: ${rupees(rows[0].meal_rate)}`,
    ...(pay.length ? ['', `${t('To pay')}:`, ...pay.map(line)] : []),
    ...(get.length ? ['', `${t('Gets back')}:`, ...get.map(line)] : []),
  ].join('\n')
}

// Pages are drawn as pictures so that Bengali text comes out correctly
export async function downloadPdf(mess, month, rows, closed, expenses) {
  const { jsPDF } = await import('jspdf')
  const W = 1240, H = 1754, L = 70
  const pdf = new jsPDF({ unit: 'px', format: [W, H], compress: true })
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')
  let y, pages = 0

  const blank = () => { c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.fillStyle = '#232c27'; y = 100 }
  const flush = () => {
    if (pages++) pdf.addPage([W, H])
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, W, H)
  }
  const room = (need) => { if (y + need > H - 70) { flush(); blank() } }
  const text = (value, x, size = 22, weight = 400, align = 'left', max) => {
    c.font = `${weight} ${size}px system-ui, sans-serif`
    c.textAlign = align
    c.fillText(value, x, y, max)
  }
  const rule = () => { c.fillRect(L, y + 12, W - 2 * L, 1); y += 48 }

  // name, meals, guests, meal cost, other, gave, carried, balance
  const at = [L, 420, 510, 650, 790, 920, 1040, W - L]
  const cells = (values, weight) => values.forEach((v, i) =>
    text(v, at[i], 20, weight, i ? 'right' : 'left', i ? 120 : 270))

  blank()
  text(mess, L, 44, 700); y += 52
  text(`${t('Hisab for {month}', { month: monthName(month) })} · ${closed ? t('Final (month closed)') : t('So far, not final')}`, L, 26); y += 40
  text(`${t('Meal rate')}: ${rupees(rows[0].meal_rate)}`, L, 26); y += 70
  cells([t('Name'), t('Meals'), t('Guests'), t('Meal cost'), rows[0].separate ? t('Establishment fee') : t('Other'), t('Gave'), t('Carried'), t('Balance')], 700); rule()
  for (const r of rows) {
    room(48)
    cells([r.name, String(r.meals), String(r.guest_meals), rupees(Number(r.meal_cost) + Number(r.guest_cost)),
      rupees(Number(r.fee) - Number(r.est_back) + Number(r.other_share)), rupees(r.paid), rupees(r.opening), rupees(r.balance)], 400)
    rule()
  }
  text(t('Balance below zero means the person has to pay.'), L, 18); y += 70
  room(140)
  text(t('Expenses'), L, 30, 700); y += 30; rule()
  for (const x of expenses) {
    room(48)
    text(niceDate(x.spent_on), L, 20)
    text(x.note ? `${x.note} (${t(x.kind)})` : t(x.kind), 260, 20, 400, 'left', 700)
    text(rupees(x.amount), W - L, 20, 400, 'right')
    rule()
  }
  if (!expenses.length) text(t('No expenses this month.'), L)
  flush()
  pdf.save(`Mess Space ${month}.pdf`)
}
