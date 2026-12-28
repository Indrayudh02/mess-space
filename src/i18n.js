import bn from './bn.js'

export let lang = 'en'
try { if (localStorage.getItem('lang') === 'bn') lang = 'bn' } catch { /* private mode */ }
document.documentElement.lang = lang

// Bengali month names, but the digits stay 0-9 like the amounts
export const locale = lang === 'bn' ? 'bn-IN-u-nu-latn' : 'en-GB'

// the English text is the key; {name} placeholders are filled from values
export function t(text, values) {
  const out = (lang === 'bn' && bn[text]) || text
  return values ? out.replace(/\{(\w+)\}/g, (_, k) => values[k]) : out
}

export function setLang(next) {
  try { localStorage.setItem('lang', next) } catch { return }
  window.location.reload()
}
