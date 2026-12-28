import { useState } from 'react'
import { House, Utensils, ClipboardList, Wallet, BellRing } from 'lucide-react'
import LangSwitch from './LangSwitch.jsx'
import { t } from './i18n'

const SLIDES = [
  [House, 'Welcome to Mess Space', 'Meals, duties and money for your shared mess, all in one place.'],
  [Utensils, 'Mark your meals', 'Turn lunch or dinner off before the cut-off, add guests, or say you are going away.'],
  [ClipboardList, 'Know whose turn it is', 'Cooking, bazar and garbage go round in turns. Tap when your work is done.'],
  [Wallet, 'Clear hisab', 'Add bazar and payments. The meal rate and everyone’s dues are worked out for you.'],
  [BellRing, 'Stay reminded', 'Tap the bell to get cut-off and turn reminders. Then join your mess with its invite code, or start one.'],
]

export default function Intro({ onDone }) {
  const [step, setStep] = useState(0)
  const [touch, setTouch] = useState(null)
  const [Icon, title, body] = SLIDES[step]
  const last = step === SLIDES.length - 1
  const move = (by) => setStep((s) => Math.min(Math.max(s + by, 0), SLIDES.length - 1))

  return (
    <div className="intro"
      onTouchStart={(e) => setTouch(e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - touch
        if (touch !== null && Math.abs(dx) > 60) move(dx < 0 ? 1 : -1)
        setTouch(null)
      }}>
      <button type="button" className="link skip" onClick={onDone}>{t('Skip')}</button>
      <div className="slide" key={step} aria-live="polite">
        <span className="art"><Icon size={56} /></span>
        <h1>{t(title)}</h1>
        <p>{t(body)}</p>
      </div>
      <div className="dots">
        {SLIDES.map((s, i) => (
          <button type="button" key={s[1]} aria-label={`${i + 1} / ${SLIDES.length}`}
            className={i === step ? 'on' : ''} onClick={() => setStep(i)} />
        ))}
      </div>
      <button type="button" className="next" onClick={last ? onDone : () => move(1)}>
        {last ? t('Get started') : t('Next')}
      </button>
      {step === 0 && <LangSwitch />}
    </div>
  )
}
