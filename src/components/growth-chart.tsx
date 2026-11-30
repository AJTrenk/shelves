'use client'

import { useId, useState } from 'react'
import { money } from '@/lib/books'
import type { GrowthPoint } from '@/lib/growth'

const W = 600, H = 190, PAD = { l: 8, r: 8, t: 14, b: 26 }
const DAY = 86_400_000
const dayLabel = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })

/**
 * How one running total grew over time: books owned, or what they are worth.
 * `points` are the totals after each day something was added, oldest first.
 * The line steps, because a total holds until the next book is added.
 */
export function GrowthChart({ points, kind, label, end }: { points: GrowthPoint[]; kind: 'count' | 'money'; label: string; end: number }) {
  const id = useId()
  const [at, setAt] = useState<number | null>(null)
  const show = (v: number) => (kind === 'money' ? money(v) : v.toLocaleString('en-US'))
  if (!points.length) return <p className="muted small">Add a book and its history starts here.</p>

  // Start a little before the first book, at zero, so the first step shows.
  const start = Math.min(points[0].t - DAY, end - 7 * DAY)
  const span = Math.max(end - start, DAY)
  const top = Math.max(...points.map((p) => p.v), 1)
  const x = (t: number) => PAD.l + ((t - start) / span) * (W - PAD.l - PAD.r)
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b)

  let line = `M${x(start).toFixed(1)},${y(0).toFixed(1)}`
  let last = 0
  for (const p of points) {
    line += ` L${x(p.t).toFixed(1)},${y(last).toFixed(1)} L${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`
    last = p.v
  }
  line += ` L${x(end).toFixed(1)},${y(last).toFixed(1)}`
  const area = `${line} L${x(end).toFixed(1)},${y(0).toFixed(1)} L${x(start).toFixed(1)},${y(0).toFixed(1)} Z`

  // The total as it stood at a moment in time.
  const totalAt = (t: number) => points.reduce((v, p) => (p.t <= t ? p.v : v), 0)
  const hoverT = at === null ? null : Math.min(Math.max(at, start), end)
  const hoverV = hoverT === null ? null : totalAt(hoverT)
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    setAt(start + ((px - PAD.l) / (W - PAD.l - PAD.r)) * span)
  }

  return (
    <figure className="growth">
      <svg
        viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${id}-t`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}
      >
        <title id={`${id}-t`}>{`${label} over time: ${show(last)} on ${dayLabel(end)}, up from 0 before ${dayLabel(points[0].t)}.`}</title>
        <line className="g-axis" x1={PAD.l} x2={W - PAD.r} y1={y(top)} y2={y(top)} strokeDasharray="2 5" />
        <line className="g-axis" x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} />
        <path className="g-area" d={area} />
        <path className="g-line" d={line} />
        <circle className="g-dot" cx={x(end)} cy={y(last)} r={4.5} />
        <text className="g-label" x={PAD.l} y={y(top) - 4}>{show(top)}</text>
        <text className="g-label" x={PAD.l} y={H - 8}>{dayLabel(start + DAY)}</text>
        <text className="g-label" x={W - PAD.r} y={H - 8} textAnchor="end">Today</text>
        {hoverT !== null && hoverV !== null ? (
          <>
            <line className="g-cross" x1={x(hoverT)} x2={x(hoverT)} y1={PAD.t} y2={y(0)} />
            <circle className="g-dot ring" cx={x(hoverT)} cy={y(hoverV)} r={5} />
          </>
        ) : null}
      </svg>
      <figcaption className="small" aria-live="polite">
        {hoverT !== null && hoverV !== null ? (
          <><b className="num">{show(hoverV)}</b> <span className="muted">on {dayLabel(hoverT)}</span></>
        ) : (
          <span className="muted">Point at the chart to see the total on any day.</span>
        )}
      </figcaption>
      <details>
        <summary className="small">Show the numbers</summary>
        <table className="data">
          <thead><tr><th>Date</th><th className="r">{label}</th></tr></thead>
          <tbody>
            {points.slice(-12).map((p) => (
              <tr key={p.t}><td>{dayLabel(p.t)}</td><td className="r num">{show(p.v)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
