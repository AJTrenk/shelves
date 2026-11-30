'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Cover, ListingChips, Stamp } from '@/components/book-bits'
import { quickList, quickUnlist } from '@/app/(app)/shelf/actions'
import { bookName, money, priceInput, SOURCE_LABEL, variantLabel, type GradeSource } from '@/lib/books'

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
  /** Marketplace only: the listing is the member's own, so they can manage it there. */
  mine?: boolean
}

const FILTERS = { all: 'All', sale: 'For sale', trade: 'For trade', unlisted: 'Not listed', mine: 'My listings' }
type Filter = keyof typeof FILTERS
type Sort = 'new' | 'value' | 'grade' | 'title' | 'issue'

const byIssue = (a: GridBook, b: GridBook) => a.issue.localeCompare(b.issue, undefined, { numeric: true })

/**
 * A searchable grid of books. In the collection each card opens the book's page;
 * in the marketplace the cards show listings, the member's own among them with
 * controls to change the price or take the listing down.
 */
export function BookGrid({
  books,
  variant,
  empty,
  initialQuery = '',
  plain = false,
}: {
  books: GridBook[]
  /** 'member' is another member's collection, seen by a connection. */
  variant: 'shelf' | 'market' | 'member'
  empty: string
  initialQuery?: string
  /** Just the cards: no search box, filter or sort. For short lists on the dashboard. */
  plain?: boolean
}) {
  const [q, setQ] = useState(initialQuery)
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('new')
  const shelf = variant === 'shelf'
  const market = variant === 'market'
  // Collection only: shows a price box under every book, to list several without opening each one.
  const [listing, setListing] = useState(false)

  const needle = q.trim().toLowerCase()
  const shown = books.filter((b) => {
    if (filter === 'sale' && !b.askCents) return false
    if (filter === 'trade' && !b.forTrade) return false
    if (filter === 'unlisted' && (b.askCents || b.forTrade)) return false
    if (filter === 'mine' && !b.mine) return false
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
      {plain ? null : (
      <div className="toolbar">
        <div className="grow">
          <input
            type="search" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={market ? 'Search listings' : 'Search title, issue or publisher'}
            aria-label={shelf ? 'Search my collection' : market ? 'Search listings' : 'Search this collection'}
          />
        </div>
        <div className="seg" role="group" aria-label="Filter">
          {(Object.keys(FILTERS) as Filter[])
            // "Not listed" only makes sense in a collection, "My listings" only in the marketplace.
            .filter((f) => (f === 'unlisted' ? shelf : f === 'mine' ? market && books.some((b) => b.mine) : true))
            .map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'trade' && market ? 'Open to trade' : f === 'mine' ? `${FILTERS[f]} (${books.filter((b) => b.mine).length})` : FILTERS[f]}
              </button>
            ))}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="new">{market ? 'Newest listed' : 'Newest added'}</option>
          <option value="value">{shelf ? 'Highest value' : 'Highest price'}</option>
          <option value="grade">Highest grade</option>
          <option value="title">Title A to Z, then issue</option>
          <option value="issue">Issue number, low to high</option>
        </select>
        {shelf && books.length ? (
          <button className={listing ? 'btn small' : 'btn ghost small'} type="button" aria-pressed={listing} onClick={() => setListing((on) => !on)}>
            {listing ? 'Done listing' : 'List books for sale'}
          </button>
        ) : null}
      </div>
      )}
      {listing ? (
        <p className="note" role="status">
          Type an asking price under a book and press List. It goes on sale straight away, and other members see it in
          the Marketplace. Unlist takes it off sale.
        </p>
      ) : null}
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
                    {shelf ? money(b.valueCents ?? 0) : b.askCents ? money(b.askCents) : market ? 'Trade only' : ''}
                  </span>
                  <span className="muted small">{b.source ? SOURCE_LABEL[b.source] : 'Not graded'}</span>
                </span>
                {shelf ? (
                  <ListingChips askCents={b.askCents} forTrade={b.forTrade} />
                ) : !market ? (
                  <ListingChips askCents={null} forTrade={b.forTrade} />
                ) : (
                  <>
                    <ListingChips askCents={null} forTrade={b.forTrade && Boolean(b.askCents)} />
                    {b.mine ? <span><span className="chip ok">Your listing</span></span> : <span className="muted small">Offered by {b.seller}</span>}
                  </>
                )}
              </>
            )
            return shelf && listing ? (
              <div className="book" key={b.id}>
                <Link className="book-in" href={`/book/${b.id}`}>{card}</Link>
                <QuickList book={b} />
              </div>
            ) : shelf ? (
              <Link className="book" key={b.id} href={`/book/${b.id}`}>{card}</Link>
            ) : market && b.mine ? (
              // The member's own listing: opens their book, with the price and a way to take it down right there.
              <div className="book" key={b.id}>
                <Link className="book-in" href={`/book/${b.id}`}>{card}</Link>
                <QuickList book={b} market />
              </div>
            ) : (
              <div className="book" key={b.id}>{card}</div>
            )
          })
        )}
      </div>
    </>
  )
}

/** A price box under a collection card: list the book, change its asking price, or take it off sale. */
function QuickList({ book, market = false }: { book: GridBook; market?: boolean }) {
  const [price, setPrice] = useState(priceInput(book.askCents))
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ good: boolean; text: string } | null>(null)
  const listed = Boolean(book.askCents)

  async function run(action: () => Promise<{ error: string | null }>, done: string) {
    setBusy(true)
    setNote(null)
    try {
      const { error } = await action()
      setNote(error ? { good: false, text: error } : { good: true, text: done })
      return !error
    } catch {
      setNote({ good: false, text: 'That did not go through. Try again.' })
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="quick"
      onSubmit={(e) => {
        e.preventDefault()
        void run(() => quickList(book.id, price), listed ? 'Price updated' : 'Listed for sale')
      }}
    >
      <input
        type="number" min={0} step={0.01} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)}
        placeholder="Price $" aria-label={`Asking price for ${bookName(book)}`} disabled={busy}
      />
      <button className="btn small" type="submit" disabled={busy}>{listed ? 'Update' : market ? 'Set price' : 'List'}</button>
      {market ? (
        // In the Marketplace every card is a listing, for sale or trade, so this takes the whole listing down.
        <button className="btn ghost small" type="button" disabled={busy} onClick={() => void run(() => quickUnlist(book.id, true), 'Listing removed')}>
          Remove listing
        </button>
      ) : listed ? (
        <button
          className="btn ghost small" type="button" disabled={busy}
          onClick={async () => { if (await run(() => quickUnlist(book.id), 'Taken off sale')) setPrice('') }}
        >
          Unlist
        </button>
      ) : null}
      {note ? <span className={note.good ? 'small up' : 'small bad'} role={note.good ? 'status' : 'alert'}>{note.text}</span> : null}
    </form>
  )
}
