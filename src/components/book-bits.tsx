import { StockCover } from '@/components/stock-cover'
import { STOCK_COVER } from '@/lib/gcd-parse'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { bookName, conditionOf, formatGrade, money, type Defect, type GradeSource } from '@/lib/books'

const PALETTE = [
  ['#fdce02', '#06103a'], ['#c2183a', '#ffffff'], ['#0033d7', '#ffffff'],
  ['#06103a', '#fdce02'], ['#f4f0e8', '#c2183a'], ['#17734a', '#ffffff'],
]

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

type CoverBook = { title: string; issue: string; publisher?: string | null; year?: number | null }

/** The member's own photo when there is one; otherwise a drawn placeholder (never publisher art). */
/**
 * A book's cover: the member's own photo, else the catalog's stock cover of
 * the issue (marked as stock), else a drawn cover with the title on it.
 */
export function Cover({ book, src, stock }: { book: CoverBook; src?: string | null; stock?: string | null }) {
  if (src) {
    return (
      <div className="cover">
        <img src={src} alt={`Photo of ${bookName(book)}`} loading="lazy" />
      </div>
    )
  }
  const drawn = <DrawnCover book={book} />
  // Only the catalog's own picture server, whatever is stored.
  return stock && STOCK_COVER.test(stock) ? <StockCover src={stock} name={bookName(book)} fallback={drawn} /> : drawn
}

function DrawnCover({ book }: { book: CoverBook }) {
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

/**
 * The gold stamp on a book: its condition in words, the grade when the copy is
 * in a grading company's case, or a plain outline when nothing is set yet.
 */
export function Stamp({ grade, source, big }: { grade: number | null; source?: GradeSource | null; big?: boolean }) {
  const size = big ? ' big' : ''
  if (grade === null) {
    return (
      <span className={`stamp none${size}`} title="No condition set yet">
        <b>–</b>
        <small>Not set</small>
      </span>
    )
  }
  if (source === 'certified') {
    return (
      <span className={`stamp${size}`} title={`Graded ${formatGrade(grade)} by a grading company`}>
        <b>{formatGrade(grade)}</b>
        <small>Graded</small>
      </span>
    )
  }
  const condition = conditionOf(grade).label
  return (
    <span className={`stamp word${size}`} title={`Condition: ${condition}`}>
      <b>{condition}</b>
      <small>Condition</small>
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
/** The Longbox wordmark, linking home. The artwork is Andrew's logo; the tagline is set as text where it is shown. */
export function Logo({ href }: { href: string }) {
  return (
    <Link className="mark" href={href} aria-label="Longbox">
      <img src="/brand/longbox-wordmark-sm.png" alt="" width={489} height={132} />
    </Link>
  )
}
