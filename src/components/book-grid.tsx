'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Cover, ListingChips, Stamp } from '@/components/book-bits'
import { followListing, unfollowListing } from '@/app/(app)/market/actions'
import { quickList, quickUnlist } from '@/app/(app)/shelf/actions'
import { bookName, money, priceInput, conditionText, variantLabel, type GradeSource } from '@/lib/books'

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
  /** The catalog's cover of the issue, shown when the book has no photo. */
  stock?: string | null
  askCents: number | null
  forTrade: boolean
  /** Collection only: the owner's own value estimate. */
  valueCents?: number
  /** Marketplace only: who is offering the book. */
  seller?: string
  /** Marketplace only: the listing is the member's own, so they can manage it there. */
  mine?: boolean
  /** Marketplace only, another member's listing: whether this member follows it, and what has changed since they did. */
  follow?: { on: boolean; change: { good: boolean; text: string } | null }
}

const FILTERS = { all: 'All', sale: 'For sale', trade: 'For trade', unlisted: 'Not listed', following: 'Following', mine: 'My listings' }
type Filter = keyof typeof FILTERS
type Sort = 'new' | 'value' | 'grade' | 'title' | 'issue'

/** How many cards are drawn at first, and how many more each press of Show more adds. */
const STEP = 240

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
  initialFilter = 'all',
  plain = false,
}: {
  books: GridBook[]
  /** 'member' is another member's collection, seen by a connection. */
  variant: 'shelf' | 'market' | 'member'
  empty: string
  initialQuery?: string
  /** The filter the page opens on: the Marketplace can open straight on the listings a member follows. */
  initialFilter?: Filter
  /** Just the cards: no search box, filter or sort. For short lists on the dashboard. */
  plain?: boolean
}) {
  const [q, setQ] = useState(initialQuery)
  const [filter, setFilter] = useState<Filter>(initialFilter)
  const [sort, setSort] = useState<Sort>('new')
  const shelf = variant === 'shelf'
  const market = variant === 'market'
  // Collection only: shows a price box under every book, to list several without opening each one.
  const [listing, setListing] = useState(false)
  // A large collection is drawn a few hundred cards at a time. Changing the search, filter or sort starts from the top again.
  const [more, setMore] = useState({ view: '', cards: STEP })

  const needle = q.trim().toLowerCase()
  const shown = books.filter((b) => {
    if (filter === 'sale' && !b.askCents) return false
    if (filter === 'trade' && !b.forTrade) return false
    if (filter === 'unlisted' && (b.askCents || b.forTrade)) return false
    if (filter === 'mine' && !b.mine) return false
    if (filter === 'following' && !b.follow?.on) return false
    return !needle || `${b.title} ${b.issue} ${b.publisher ?? ''} ${b.variantNote ?? ''} ${(b.marks ?? []).join(' ')} ${b.seller ?? ''}`.toLowerCase().includes(needle)
  })
  // Books arrive newest first, so "new" keeps the order as it is.
  if (sort === 'value') shown.sort((a, b) => (b.valueCents ?? b.askCents ?? 0) - (a.valueCents ?? a.askCents ?? 0))
  if (sort === 'grade') shown.sort((a, b) => (b.grade ?? -1) - (a.grade ?? -1))
  if (sort === 'title') shown.sort((a, b) => a.title.localeCompare(b.title) || byIssue(a, b))
  // Issue number first, lowest to highest, whatever the series; the title settles ties.
  if (sort === 'issue') shown.sort((a, b) => byIssue(a, b) || a.title.localeCompare(b.title))
  const view = `${needle}|${filter}|${sort}`
  const cards = more.view === view ? more.cards : STEP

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
            // "Not listed" only makes sense in a collection; "Following" and "My listings" only in the marketplace.
            .filter((f) => (f === 'unlisted' ? shelf : f === 'mine' ? market && books.some((b) => b.mine) : f === 'following' ? market && (filter === 'following' || books.some((b) => b.follow?.on)) : true))
            .map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'trade' && market ? 'Open to trade' : f === 'mine' ? `${FILTERS[f]} (${books.filter((b) => b.mine).length})` : f === 'following' ? `${FILTERS[f]} (${books.filter((b) => b.follow?.on).length})` : FILTERS[f]}
              </button>
            ))}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="new">{market ? 'Newest listed' : 'Newest added'}</option>
          <option value="value">{shelf ? 'Highest value' : 'Highest price'}</option>
          <option value="grade">Best condition</option>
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
      <div className={market ? 'grid market' : 'grid'}>
        {shown.length === 0 ? (
          <p className="empty">
            {books.length === 0 ? empty : filter === 'following' ? 'You are not following a listing. Press Follow on one to see here when its price changes.' : 'No books match. Clear the search or change the filter.'}
          </p>
        ) : (
          shown.slice(0, cards).map((b) => {
            const info = (
                <>
                <span className="t">{bookName(b)}</span>
                {b.variantNote ? <span className="muted small">{variantLabel(b.variantNote)}</span> : null}
                {b.marks?.map((m) => <span key={m} className="muted small">{m}</span>)}
                {shelf && (b.copies ?? 1) > 1 ? <span className="muted small">You own {b.copies} copies</span> : null}
                <span className="m">
                  <span className="num">
                    {shelf ? money(b.valueCents ?? 0) : b.askCents ? money(b.askCents) : market ? 'Trade only' : ''}
                  </span>
                  <span className="muted small">{conditionText(b.grade, b.source, 'No condition set')}</span>
                </span>
                {shelf ? (
                  <ListingChips askCents={b.askCents} forTrade={b.forTrade} />
                ) : !market ? (
                  <ListingChips askCents={null} forTrade={b.forTrade} />
                ) : (
                  <>
                    <ListingChips askCents={null} forTrade={b.forTrade && Boolean(b.askCents)} />
                    {b.mine ? <span><span className="chip ok">Your listing</span></span> : <span className="muted small">Offered by {b.seller}</span>}
                    {b.follow?.on && b.follow.change ? <span className={b.follow.change.good ? 'chg up' : 'chg bad'}>{b.follow.change.text}</span> : null}
                  </>
                )}
                </>
            )
            const card = (
              <>
                <Stamp grade={b.grade} source={b.source} />
                <Cover book={b} src={b.photo} stock={b.stock} />
                <span className="facts">{info}</span>
              </>
            )
            if (market) {
              // A listing: the cover, and beside it (under it on a wide screen) the facts with the listing's buttons.
              // Another member's listing opens its page, where an offer can be made. The member's own opens
              // their book, and carries its price and a way to take it down.
              return (
                <div className="book" key={b.id}>
                  <Stamp grade={b.grade} source={b.source} />
                  <Link className="book-in" href={b.mine ? `/book/${b.id}` : `/market/${b.id}`} aria-label={bookName(b)}><Cover book={b} src={b.photo} stock={b.stock} /></Link>
                  <div className="side">
                    <Link className="facts" href={b.mine ? `/book/${b.id}` : `/market/${b.id}`}>{info}</Link>
                    {b.mine ? <QuickList book={b} market /> : b.follow ? <FollowButton book={b} /> : null}
                  </div>
                </div>
              )
            }
            return shelf && listing ? (
              <div className="book" key={b.id}>
                <Link className="book-in" href={`/book/${b.id}`}>{card}</Link>
                <QuickList book={b} />
              </div>
            ) : shelf ? (
              <Link className="book" key={b.id} href={`/book/${b.id}`}>{card}</Link>
            ) : (
              <div className="book" key={b.id}>{card}</div>
            )
          })
        )}
      </div>
      {shown.length > cards ? (
        <div className="acts" id="show-more" style={{ justifyContent: 'center' }}>
          <span className="muted small">Showing {cards.toLocaleString('en-US')} of {shown.length.toLocaleString('en-US')} books</span>
          <button className="btn" type="button" onClick={() => setMore({ view, cards: cards + STEP })}>Show more</button>
        </div>
      ) : null}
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

/** Follow another member's listing, to be shown when its price drops or it changes. Press again to stop. */
export function FollowButton({ book, showChange = false }: { book: Pick<GridBook, 'id' | 'title' | 'issue' | 'follow'>; /** Also say what has changed since the member followed. */ showChange?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const on = Boolean(book.follow?.on)

  async function toggle() {
    setBusy(true)
    setFailed(null)
    try {
      const { error } = await (on ? unfollowListing(book.id) : followListing(book.id))
      setFailed(error)
    } catch {
      setFailed('That did not go through. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ctl">
      <button
        className={on ? 'btn small follow on' : 'btn ghost small follow'} type="button" aria-pressed={on} disabled={busy} onClick={() => void toggle()}
        aria-label={on ? `Stop following ${bookName(book)}` : `Follow ${bookName(book)}`} title={on ? 'Press to stop following' : 'See when the price drops or the listing changes'}
      >
        {on ? 'Following' : 'Follow'}
      </button>
      {showChange && on && book.follow?.change ? <span className={book.follow.change.good ? 'chg up' : 'chg bad'}>{book.follow.change.text}</span> : null}
      {failed ? <span className="small bad" role="alert">{failed}</span> : null}
    </div>
  )
}
