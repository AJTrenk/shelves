import Link from 'next/link'
import type { CSSProperties } from 'react'
import { bookName, formatGrade, gradeLabel, money, type Defect } from '@/lib/books'

const PALETTE = [
  ['#f5b841', '#17243a'], ['#c2183a', '#ffffff'], ['#0a69a8', '#ffffff'],
  ['#17243a', '#f5b841'], ['#f4f0e8', '#c2183a'], ['#17734a', '#ffffff'],
]

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

type CoverBook = { title: string; issue: string; publisher?: string | null; year?: number | null }

/** The member's own photo when there is one; otherwise a drawn placeholder (never publisher art). */
export function Cover({ book, src }: { book: CoverBook; src?: string | null }) {
  if (src) {
    return (
      <div className="cover">
        <img src={src} alt={`Photo of ${bookName(book)}`} loading="lazy" />
      </div>
    )
  }
  const [bg, fg] = PALETTE[hash(book.title) % PALETTE.length]
  return (
    <div
      className="cover"
      style={{ '--cb': bg, '--cf': fg } as CSSProperties}
      role="img"
      aria-label={`Placeholder cover for ${bookName(book)}`}
    >
      <span className="c-pub">{[book.publisher, book.year].filter(Boolean).join(' · ')}</span>
      <span className="c-title">{book.title}</span>
      <span className="c-num">#{book.issue}</span>
    </div>
  )
}

/** The gold grade stamp, or a plain outline when the book has not been graded yet. */
export function Stamp({ grade, big }: { grade: number | null; big?: boolean }) {
  if (grade === null) {
    return (
      <span className={big ? 'stamp none big' : 'stamp none'} title="Not graded yet">
        <b>–</b>
        <small>No grade</small>
      </span>
    )
  }
  return (
    <span className={big ? 'stamp big' : 'stamp'} title={`Grade ${formatGrade(grade)}`}>
      <b>{formatGrade(grade)}</b>
      <small>{gradeLabel(grade)}</small>
    </span>
  )
}

export function ListingChips({ askCents, forTrade }: { askCents: number | null; forTrade: boolean }) {
  return (
    <span className="chips">
      {askCents ? <span className="chip sale">{money(askCents)}</span> : null}
      {forTrade ? <span className="chip trade">Trade</span> : null}
    </span>
  )
}

export function DefectList({ defects }: { defects: Defect[] }) {
  return (
    <ul className="defects">
      {defects.map((d, i) => (
        <li key={i}>
          <span className={`sev ${d.severity}`}>{d.severity}</span>
          <span>
            <b>{d.area}.</b> {d.note}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** The Longbox mark: a long box with three bagged books standing in it. */
export function Mark({ size = 30 }: { size?: number }) {
  const ink = 'var(--ink)'
  const paper = 'var(--card)'
  return (
    <svg viewBox="-2 -4 68 68" width={size} height={size} fill="none" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 26 42 10 60 20 22 36Z" fill={ink} />
      <g stroke={ink} strokeWidth="2.4">
        <path d="M11 24.5 39 12.5V-1L11 11Z" fill={paper} />
        <path d="M14.5 23 39 12.5V2L14.5 12.5Z" fill="var(--key)" stroke="none" />
        <path d="M16 30 44 18V4.5L16 16.5Z" fill={paper} />
        <path d="M19.5 28.5 44 18V7.5L19.5 18Z" fill="var(--key)" stroke="none" />
        <path d="M21 35.5 49 23.5V10L21 22Z" fill={paper} />
        <path d="M24.5 34 49 23.5V13L24.5 23.5Z" fill="var(--key)" stroke="none" />
      </g>
      <path d="M4 26 22 36V61L4 51Z" fill={ink} stroke={ink} strokeWidth="2.4" />
      <path d="M22 36 60 20V45L22 61Z" fill={paper} stroke={ink} strokeWidth="2.4" />
      <path d="M7.5 31.9 13 35V47L19 50.3V56.3L7.5 49.9Z" fill={paper} />
      <path d="M36 42.5 47 37.9" stroke={ink} strokeWidth="4.6" strokeLinecap="round" />
    </svg>
  )
}

export function Logo({ href }: { href: string }) {
  return (
    <Link className="mark" href={href} aria-label="Longbox">
      <Mark />
      LONGBOX
    </Link>
  )
}
