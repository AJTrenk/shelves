import Link from 'next/link'
import type { CSSProperties } from 'react'
import { bookName, formatGrade, gradeLabel, money, type Defect } from '@/lib/books'

const PALETTE = [
  ['#ffd60a', '#12141a'], ['#c2183a', '#ffffff'], ['#0a69a8', '#ffffff'],
  ['#12141a', '#ffd60a'], ['#f1eee4', '#c2183a'], ['#17734a', '#ffffff'],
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

export function Stamp({ grade, big }: { grade: number; big?: boolean }) {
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

export function Logo({ href }: { href: string }) {
  return (
    <Link className="mark" href={href}>
      <i aria-hidden="true">
        <span />
        <span />
        <span />
      </i>
      SHELVES
    </Link>
  )
}
