'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Cover, ListingChips, Stamp } from '@/components/book-bits'
import { bookName, money, SOURCE_LABEL, variantLabel, type GradeSource } from '@/lib/books'

export type GridBook = {
  id: string
  title: string
  issue: string
  publisher: string | null
  /** Which variant cover, if it is not the regular one. */
  variantNote?: string | null
  /** Signed and remarked notes, such as "Signed by Jim Lee, certified". */
  marks?: string[]
  /** How many copies of this issue the member owns, when more than one. */
  copies?: number
  year: number | null
  grade: number | null
  source: GradeSource | null
  photo: string | null
  askCents: number | null
  forTrade: boolean
  /** Collection only: the owner's own value estimate. */
  valueCents?: number
  /** Marketplace only: who is offering the book. */
  seller?: string
}

const FILTERS = { all: 'All', sale: 'For sale', trade: 'For trade', unlisted: 'Not listed' }
type Filter = keyof typeof FILTERS
type Sort = 'new' | 'value' | 'grade' | 'title' | 'issue'

const byIssue = (a: GridBook, b: GridBook) => a.issue.localeCompare(b.issue, undefined, { numeric: true })

/**
 * A searchable grid of books. In the collection each card opens the book's page;
 * in the marketplace the cards show another member's listing.
 */
export function BookGrid({
  books,
  variant,
  empty,
  initialQuery = '',
}: {
  books: GridBook[]
  variant: 'shelf' | 'market'
  empty: string
  initialQuery?: string
}) {
  const [q, setQ] = useState(initialQuery)
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('new')
  const shelf = variant === 'shelf'

  const needle = q.trim().toLowerCase()
  const shown = books.filter((b) => {
    if (filter === 'sale' && !b.askCents) return false
    if (filter === 'trade' && !b.forTrade) return false
    if (filter === 'unlisted' && (b.askCents || b.forTrade)) return false
    return !needle || `${b.title} ${b.issue} ${b.publisher ?? ''} ${b.variantNote ?? ''} ${(b.marks ?? []).join(' ')} ${b.seller ?? ''}`.toLowerCase().includes(needle)
  })
  // Books arrive newest first, so "new" keeps the order as it is.
  if (sort === 'value') shown.sort((a, b) => (b.valueCents ?? b.askCents ?? 0) - (a.valueCents ?? a.askCents ?? 0))
  if (sort === 'grade') shown.sort((a, b) => (b.grade ?? -1) - (a.grade ?? -1))
  if (sort === 'title') shown.sort((a, b) => a.title.localeCompare(b.title) || byIssue(a, b))
  // Issue number first, lowest to highest, whatever the series; the title settles ties.
  if (sort === 'issue') shown.sort((a, b) => byIssue(a, b) || a.title.localeCompare(b.title))

  return (
    <>
      <div className="toolbar">
        <div className="grow">
          <input
            type="search" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={shelf ? 'Search title, issue or publisher' : 'Search listings'}
            aria-label={shelf ? 'Search my collection' : 'Search listings'}
          />
        </div>
        <div className="seg" role="group" aria-label="Filter">
          {(Object.keys(FILTERS) as Filter[])
            .filter((f) => shelf || f !== 'unlisted')
            .map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'trade' && !shelf ? 'Open to trade' : FILTERS[f]}
              </button>
            ))}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="new">{shelf ? 'Newest added' : 'Newest listed'}</option>
          <option value="value">{shelf ? 'Highest value' : 'Highest price'}</option>
          <option value="grade">Highest grade</option>
          <option value="title">Title A to Z, then issue</option>
          <option value="issue">Issue number, low to high</option>
        </select>
      </div>
      <div className="grid">
        {shown.length === 0 ? (
          <p className="empty">{books.length === 0 ? empty : 'No books match. Clear the search or change the filter.'}</p>
        ) : (
          shown.map((b) => {
            const card = (
              <>
                <Stamp grade={b.grade} />
                <Cover book={b} src={b.photo} />
                <span className="t">{bookName(b)}</span>
                {b.variantNote ? <span className="muted small">{variantLabel(b.variantNote)}</span> : null}
                {b.marks?.map((m) => <span key={m} className="muted small">{m}</span>)}
                {shelf && (b.copies ?? 1) > 1 ? <span className="muted small">You own {b.copies} copies</span> : null}
                <span className="m">
                  <span className="num">
                    {shelf ? money(b.valueCents ?? 0) : b.askCents ? money(b.askCents) : 'Trade only'}
                  </span>
                  <span className="muted small">{b.source ? SOURCE_LABEL[b.source] : 'Not graded'}</span>
                </span>
                {shelf ? (
                  <ListingChips askCents={b.askCents} forTrade={b.forTrade} />
                ) : (
                  <>
                    <ListingChips askCents={null} forTrade={b.forTrade && Boolean(b.askCents)} />
                    <span className="muted small">Offered by {b.seller}</span>
                  </>
                )}
              </>
            )
            return shelf ? (
              <Link className="book" key={b.id} href={`/book/${b.id}`}>{card}</Link>
            ) : (
              <div className="book" key={b.id}>{card}</div>
            )
          })
        )}
      </div>
    </>
  )
}
