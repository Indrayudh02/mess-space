import { lang, setLang } from './i18n'

export default function LangSwitch() {
  return (
    <div className="row lang" role="group" aria-label="Language / ভাষা">
      {[['en', 'English'], ['bn', 'বাংলা']].map(([code, label]) => (
        <button type="button" key={code} className={lang === code ? 'on' : ''}
          onClick={() => code !== lang && setLang(code)}>{label}</button>
      ))}
    </div>
  )
}
