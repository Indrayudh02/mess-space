// rent, Wi-Fi, cook salary, electricity and water are each counted on their own
export const ITEMS = { rent: 'Rent', wifi: 'Wi-Fi', cook: 'Cook salary', electricity: 'Electricity', water: 'Water' }
// these are collected by a chosen person and never touch the mess fund
export const OWN = ['rent', 'wifi', 'cook', 'electricity']
export const ACCOUNTS = { meal: 'Meal money', establishment: 'Establishment fee', ...ITEMS }
export const NOT_FUND = `(${OWN.join(',')})`

export const byItem = (rows) => Object.fromEntries((rows ?? []).map((x) => [x.item, x]))
// Wi-Fi is off until someone turns it on, since many messes have none
export const isOn = (items, item) => items[item]?.enabled ?? item !== 'wifi'
export const isOverdue = (row, today) =>
  Number(row.due) >= 1 && (Number(row.carried) >= 1 || (!!row.due_date && today > row.due_date))
