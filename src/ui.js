import { t, locale } from './i18n'

// "26 Dec" instead of 2026-12-26
export const niceDate = (iso) => new Date(`${iso}T00:00:00Z`)
  .toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })

// In-app replacement for the browser's confirm and alert boxes
export function ask(message, yes = t('Yes'), no = t('Cancel')) {
  return new Promise((resolve) => {
    const box = document.createElement('dialog')
    const text = document.createElement('p')
    text.textContent = message
    const row = document.createElement('div')
    row.className = 'actions'
    for (const [label, value] of [[no, 'no'], [yes, 'yes']]) {
      if (!label) continue
      const button = document.createElement('button')
      button.textContent = label
      if (value === 'yes') button.className = 'on'
      button.onclick = () => box.close(value)
      row.append(button)
    }
    box.append(text, row)
    box.onclose = () => { box.remove(); resolve(box.returnValue === 'yes') }
    document.body.append(box)
    box.showModal()
  })
}
