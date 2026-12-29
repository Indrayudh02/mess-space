import { useEffect, useState } from 'react'
import { rupees } from './money'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// an amount that rolls up to its value when it appears or changes
export default function CountUp({ value }) {
  const [shown, setShown] = useState(() => (calm() ? value : 0))

  useEffect(() => {
    if (calm()) return setShown(value)
    let frame, start
    const step = (now) => {
      start ??= now
      const part = Math.min((now - start) / 700, 1)
      setShown(part === 1 ? value : Math.round(value * (1 - (1 - part) ** 3)))
      if (part < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value])

  return rupees(shown)
}
