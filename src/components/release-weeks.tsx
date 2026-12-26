import type { ReactNode } from 'react'
import { byWeek, part, releaseDay, weekName, weekRange } from '@/lib/release-dates'
import type { Release } from '@/lib/releases'

/** The credit Metron's licence asks for, wherever its release dates are shown. */
export function ReleaseCredit() {
  return (
    <>
      Release dates from <a href="https://metron.cloud" target="_blank" rel="noreferrer">Metron</a>, licensed under{' '}
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. Dates can move.
    </>
  )
}

/**
 * The release calendar: one fold per week, the first open and one open at a
 * time, and inside it a calendar tile per day beside that day's issues.
 * `beside` draws what goes at the end of an issue's line (a member's buttons,
 * a "Your series" mark) and `below` what goes under its name (the way to its
 * covers); each draws nothing when it is left out.
 */
export function ReleaseWeeks({ releases, today, group, beside, below }: { releases: Release[]; today: string; group: string; beside?: (r: Release) => ReactNode; below?: (r: Release) => ReactNode }) {
  return (
    <div className="weeks">
      {[...byWeek(releases)].map(([monday, days], i) => {
        const count = [...days.values()].reduce((n, list) => n + list.length, 0)
        return (
          // One week open at a time, so the list stays short on a phone. The first week starts open.
          <details className="week" key={monday} name={group} open={i === 0}>
            <summary>
              <span className="week-name">{weekName(monday, today)}</span>
              <span className="muted small">{weekRange(monday)}</span>
              <span className="chip">{count === 1 ? '1 issue' : `${count} issues`}</span>
            </summary>
            {[...days].map(([d, issues]) => (
              <div className="cal-day" key={d}>
                <div className={d <= today ? 'cal-tile out' : 'cal-tile'} aria-hidden="true">
                  <small>{part(d, { weekday: 'short' })}</small>
                  <b>{part(d, { day: 'numeric' })}</b>
                  <small>{part(d, { month: 'short' })}</small>
                </div>
                <div className="cal-list">
                  <h3 className="cal-date">{releaseDay(d)}{d <= today ? <span className="chip ok" style={{ marginLeft: 8 }}>Out now</span> : null}</h3>
                  <ul className="rows">
                    {issues.map((r) => (
                      <li key={`${r.k}#${r.y}#${r.n}`}>
                        <div><b>{`${r.s} #${r.n}`}</b>{r.y ? <span className="muted small"> {r.y} series</span> : null}{below?.(r)}</div>
                        {beside?.(r)}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </details>
        )
      })}
    </div>
  )
}
