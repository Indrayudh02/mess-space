import { t } from './i18n'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function add(className, parent = document.body) {
  const el = document.createElement('div')
  el.className = className
  parent.append(el)
  return el
}

// a buzz, a burst of confetti and a short cheer
export function celebrate(message) {
  navigator.vibrate?.([40, 60, 80])
  const layer = add('party')
  layer.setAttribute('role', 'status')
  add('cheer', layer).textContent = message
  if (!calm()) {
    const colours = ['#2a4d3c', '#6b9c77', '#e9a93a', '#b4532f', '#7aa6d8']
    for (let i = 0; i < 70; i++) {
      const bit = add('bit', layer)
      bit.style.background = colours[i % colours.length]
      bit.style.setProperty('--x', `${(Math.random() - 0.5) * 90}vw`)
      bit.style.setProperty('--y', `${(Math.random() - 0.7) * 80}vh`)
      bit.style.setProperty('--r', `${Math.random() * 720}deg`)
    }
  }
  setTimeout(() => layer.remove(), 1900)
}

// spins a wheel of names and stops on the one who goes first
export function spinWheel(title, names) {
  if (calm() || names.length < 2) return Promise.resolve()
  const layer = add('party dim')
  add('wheel-title', layer).textContent = title
  add('pointer', layer).textContent = '▼'
  const wheel = add('wheel', layer)
  const slice = 360 / names.length
  wheel.style.background = `conic-gradient(${names.map((_, i) =>
    `${['#e3edde', '#f6e3b8'][i % 2]} ${i * slice}deg ${(i + 1) * slice}deg`).join(', ')})`
  names.forEach((name, i) => {
    const label = add('wheel-name', wheel)
    label.textContent = name.split(' ')[0]
    label.style.transform = `rotate(${(i + 0.5) * slice}deg)`
  })
  const result = add('cheer', layer)
  // five turns, ending with the first name under the pointer
  wheel.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${1800 - slice / 2}deg)` }],
    { duration: 2600, easing: 'cubic-bezier(.15,.7,.15,1)', fill: 'forwards' })
  return new Promise((resolve) => setTimeout(() => {
    navigator.vibrate?.(80)
    result.textContent = t('{name} goes first!', { name: names[0].split(' ')[0] })
    setTimeout(() => { layer.remove(); resolve() }, 1300)
  }, 2650))
}
