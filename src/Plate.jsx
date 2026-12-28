import { t } from './i18n'

// The meal switch: a full thali means you are eating, an empty one means you are not
export default function Plate({ on, disabled, onClick, label }) {
  return (
    <button type="button" className={`plate ${on ? 'full' : ''}`} disabled={disabled}
      aria-pressed={on} aria-label={label} onClick={onClick}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="47" fill="#dfe4e1" />
        <circle cx="50" cy="50" r="40" fill="#f6f8f7" stroke="#c3ccc6" strokeWidth="1.5" />
        <g className="food">
          <path d="M22 62c2-16 13-24 27-23s22 10 22 22c-8 9-40 10-49 1z" fill="#fff" stroke="#ddd8c4" strokeWidth="1.5" />
          <path d="M36 52l5 2M50 47l5 1M58 57l4 3M44 60l5 1" stroke="#ddd8c4" strokeWidth="2" strokeLinecap="round" />
          <circle cx="33" cy="30" r="12" fill="#c3ccc6" /><circle cx="33" cy="30" r="9" fill="#e9a93a" />
          <circle cx="62" cy="27" r="11" fill="#c3ccc6" /><circle cx="62" cy="27" r="8" fill="#b4532f" />
          <circle cx="76" cy="47" r="7" fill="#6b9c77" />
        </g>
      </svg>
      <span>{on ? t("I'm eating") : t('Skipping')}</span>
    </button>
  )
}
