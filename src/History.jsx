import { Fragment } from 'react'
import { niceDate } from './ui'
import { rupees } from './money'

// Rows grouped by date. Tap a row to see its details and actions.
export default function History({ items, empty }) {
  if (items.length === 0) return <p className="muted">{empty}</p>
  const dates = [...new Set(items.map((x) => x.date))]
  return dates.map((date) => {
    const day = items.filter((x) => x.date === date)
    return (
      <Fragment key={date}>
        <div className="day">
          <span>{niceDate(date)}</span>
          <span>{rupees(day.reduce((n, x) => n + Number(x.amount), 0))}</span>
        </div>
        <div className="group">
          {day.map((x) => (
            <details key={x.id} name="history">
              <summary>
                <span className="icon">{x.icon}</span>
                <span className="what"><b className="cap">{x.title}</b><small>{x.sub}</small>{x.by && <small>{x.by}</small>}</span>
                {x.tag && <em>{x.tag}</em>}
                <b>{rupees(x.amount)}</b>
              </summary>
              <div className="more">
                {x.details.map((line) => <p key={line}>{line}</p>)}
                {x.actions && <div className="actions">{x.actions}</div>}
              </div>
            </details>
          ))}
        </div>
      </Fragment>
    )
  })
}
