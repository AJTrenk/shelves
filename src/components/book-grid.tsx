'use client'

import Link from 'next/link'
import { Fragment, useState } from 'react'
import { Cover, ListingChips, Stamp } from '@/components/book-bits'
import { followListing, unfollowListing } from '@/app/(app)/market/actions'
import { organizeBooks, quickList, quickUnlist, saveArrangement } from '@/app/(app)/shelf/actions'
import { GROUPS, SORTS, arrange, type GroupBy, type SortBy } from '@/lib/arrange'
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
  /** The character or team the book is filed under: the member's choice, or else worked out from the title. */
  character?: string
  /** Collection only: the member chose `character` themselves. */
  filed?: boolean
  /** Collection only: the box the member keeps it in. */
  box?: string | null
  /** Collection only: the member's own score out of 10 and its tier, when they have rated the comic. */
  rating?: number | null
  ratingTier?: 1 | 2 | 3
  /** Marketplace only: who is offering the book. */
  seller?: string
  /** Marketplace only: the listing is the member's own, so they can manage it there. */
  mine?: boolean
  /** Marketplace only, another member's listing: whether this member follows it, and what has changed since they did. */
  follow?: { on: boolean; change: { good: boolean; text: string } | null }
}

const FILTERS = { all: 'All', sale: 'For sale', trade: 'For trade', unlisted: 'Not listed', following: 'Following', mine: 'My listings' }
type Filter = keyof typeof FILTERS

/** How many cards are drawn at first, and how many more each press of Show more adds. */
const STEP = 240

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
  arrangement,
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
  /** Collection only: how the member last grouped and sorted the page, and whether books for sale are hidden. */
  arrangement?: { group: GroupBy; sort: SortBy; hideSale?: boolean }
}) {
  const [q, setQ] = useState(initialQuery)
  const [filter, setFilter] = useState<Filter>(initialFilter)
  const [sort, setSort] = useState<SortBy>(arrangement?.sort ?? 'new')
  const [group, setGroup] = useState<GroupBy>(arrangement?.group ?? 'none')
  // Collection only: books listed for sale are left off the page. They are still in the collection and its totals.
  const [hideSale, setHideSale] = useState(Boolean(arrangement?.hideSale))
  const shelf = variant === 'shelf'
  const market = variant === 'market'
  // Collection only: shows a price box under every book, to list several without opening each one.
  const [listing, setListing] = useState(false)
  // Collection only: tap books to select them, then put them in a box or file them under a character.
  const [organizing, setOrganizing] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  // A large collection is drawn a few hundred cards at a time. Changing the search, filter or sort starts from the top again.
  const [more, setMore] = useState({ view: '', cards: STEP })

  const needle = q.trim().toLowerCase()
  const onSale = shelf ? books.filter((b) => b.askCents).length : 0
  const shown = books.filter((b) => {
    if (shelf && hideSale && b.askCents) return false
    if (filter === 'sale' && !b.askCents) return false
    if (filter === 'trade' && !b.forTrade) return false
    if (filter === 'unlisted' && (b.askCents || b.forTrade)) return false
    if (filter === 'mine' && !b.mine) return false
    if (filter === 'following' && !b.follow?.on) return false
    return !needle || `${b.title} ${b.issue} ${b.publisher ?? ''} ${b.variantNote ?? ''} ${(b.marks ?? []).join(' ')} ${b.seller ?? ''} ${b.character ?? ''} ${b.box ?? ''}`.toLowerCase().includes(needle)
  })
  // Books arrive newest first, so "new" keeps the order as it is. The Marketplace has no groups.
  const groups = arrange(shown, market ? 'none' : group, sort)
  const view = `${needle}|${filter}|${sort}|${group}|${hideSale}`
  const cards = more.view === view ? more.cards : STEP
  // The groups as they are drawn: whole groups, then part of one, until `cards` books are on the page.
  let room = cards
  const drawn = groups.flatMap((g) => {
    if (room <= 0) return []
    const part = g.books.slice(0, room)
    room -= part.length
    return [{ ...g, total: g.books.length, books: part }]
  })

  /** The collection remembers how it was last arranged, for next time and for other devices. */
  function rearrange(next: { group?: GroupBy; sort?: SortBy; hideSale?: boolean }) {
    if (next.group) setGroup(next.group)
    if (next.sort) setSort(next.sort)
    if (next.hideSale !== undefined) {
      setHideSale(next.hideSale)
      // With books for sale hidden, the "For sale" filter would show nothing.
      if (next.hideSale && filter === 'sale') setFilter('all')
    }
    if (shelf) void saveArrangement(next.group ?? group, next.sort ?? sort, next.hideSale ?? hideSale).catch(() => {})
  }
  const toggle = (id: string) =>
    setPicked((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })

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
            .filter((f) => (f === 'sale' && shelf && hideSale ? false : f === 'unlisted' ? shelf : f === 'mine' ? market && books.some((b) => b.mine) : f === 'following' ? market && (filter === 'following' || books.some((b) => b.follow?.on)) : true))
            .map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'trade' && market ? 'Open to trade' : f === 'mine' ? `${FILTERS[f]} (${books.filter((b) => b.mine).length})` : f === 'following' ? `${FILTERS[f]} (${books.filter((b) => b.follow?.on).length})` : FILTERS[f]}
              </button>
            ))}
        </div>
        {market ? null : (
          <select id="group-by" value={group} onChange={(e) => rearrange({ group: e.target.value as GroupBy })} aria-label="Group the books">
            {(Object.keys(GROUPS) as GroupBy[])
              // Boxes are the owner's own: a connection's collection is not shown by box.
              .filter((g) => g !== 'box' || shelf)
              .map((g) => <option key={g} value={g}>{GROUPS[g]}</option>)}
          </select>
        )}
        <select id="sort-by" value={sort} onChange={(e) => rearrange({ sort: e.target.value as SortBy })} aria-label="Sort">
          {(Object.keys(SORTS) as SortBy[])
            // Ratings are the member's own, so only their own collection sorts by them.
            .filter((k) => k !== 'rating' || shelf)
            .map((k) => (
            <option key={k} value={k}>{k === 'new' && market ? 'Newest listed' : k === 'value' && !shelf ? 'Highest price' : SORTS[k]}</option>
          ))}
        </select>
        {shelf && onSale ? (
          <label className="check hide-sale">
            <input id="hide-sale" type="checkbox" checked={hideSale} onChange={(e) => rearrange({ hideSale: e.target.checked })} />
            <span>Hide books for sale</span>
          </label>
        ) : null}
        {shelf && books.length ? (
          <>
            <button className={organizing ? 'btn small' : 'btn ghost small'} type="button" aria-pressed={organizing} onClick={() => { setOrganizing((on) => !on); setListing(false); setPicked(new Set()) }}>
              {organizing ? 'Done organizing' : 'Organize'}
            </button>
            <button className={listing ? 'btn small' : 'btn ghost small'} type="button" aria-pressed={listing} onClick={() => { setListing((on) => !on); setOrganizing(false) }}>
              {listing ? 'Done listing' : 'List books for sale'}
            </button>
          </>
        ) : null}
      </div>
      )}
      {listing ? (
        <p className="note" role="status">
          Type an asking price under a book and press List. It goes on sale straight away, and other members see it in
          the Marketplace. Unlist takes it off sale.
        </p>
      ) : null}
      {shelf && hideSale && onSale ? (
        <p className="note" id="hidden-sale" role="status">
          {onSale.toLocaleString('en-US')} {onSale === 1 ? 'book you have for sale is' : 'books you have for sale are'} hidden from this page. {onSale === 1 ? 'It still counts' : 'They still count'} in your collection&apos;s totals and {onSale === 1 ? 'shows' : 'show'} in the Marketplace.{' '}
          <button className="link" type="button" onClick={() => rearrange({ hideSale: false })}>Show {onSale === 1 ? 'it' : 'them'}</button>
        </p>
      ) : null}
      {organizing ? (
        <Organizer
          books={books}
          picked={picked}
          shown={shown.length}
          onAll={() => setPicked(new Set(shown.map((b) => b.id)))}
          onClear={() => setPicked(new Set())}
        />
      ) : null}
      <div className={market ? 'grid market' : 'grid'}>
        {shown.length === 0 ? (
          <p className="empty">
            {books.length === 0 ? empty : filter === 'following' ? 'You are not following a listing. Press Follow on one to see here when its price changes.' : 'No books match. Clear the search or change the filter.'}
          </p>
        ) : (
          drawn.map((g) => (
            <Fragment key={g.key || 'all'}>
            {g.label ? (
              <h3 className="grid-head" data-group={g.label}>
                {g.label} <span className="muted small">{g.total.toLocaleString('en-US')} {g.total === 1 ? 'book' : 'books'}</span>
              </h3>
            ) : null}
            {g.books.map((b) => {
            const info = (
                <>
                <span className="t">{bookName(b)}</span>
                {b.variantNote ? <span className="muted small">{variantLabel(b.variantNote)}</span> : null}
                {b.marks?.map((m) => <span key={m} className="muted small">{m}</span>)}
                {shelf && (b.copies ?? 1) > 1 ? <span className="muted small">You own {b.copies} copies</span> : null}
                {organizing ? <span className="muted small where">{b.box || 'No box'} · {b.character}</span> : null}
                <span className="m">
                  <span className="num">
                    {shelf ? money(b.valueCents ?? 0) : b.askCents ? money(b.askCents) : market ? 'Trade only' : ''}
                  </span>
                  <span className="muted small">{conditionText(b.grade, b.source, 'No condition set')}</span>
                </span>
                {shelf && b.rating != null ? (
                  <span><span className={`score tiny t${b.ratingTier ?? 1}`} title="Your rating out of 10">My rating {b.rating.toFixed(1)}</span></span>
                ) : null}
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
            if (organizing) {
              const on = picked.has(b.id)
              return (
                <button className={on ? 'book pick on' : 'book pick'} key={b.id} type="button" aria-pressed={on} aria-label={`${on ? 'Selected' : 'Select'}: ${bookName(b)}`} onClick={() => toggle(b.id)}>
                  <span className="tick" aria-hidden="true">{on ? '✓' : ''}</span>
                  {card}
                </button>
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
            })}
            </Fragment>
          ))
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

/**
 * The bar shown while organizing: how many books are selected, and where to put
 * them. A box is wherever the member keeps the books; "file under" is the
 * character or team they group them by. Typing "spider" in the search box and
 * selecting everything shown does a whole character in one go.
 */
function Organizer({ books, picked, shown, onAll, onClear }: { books: GridBook[]; picked: Set<string>; shown: number; onAll: () => void; onClear: () => void }) {
  const [box, setBox] = useState('')
  const [under, setUnder] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ good: boolean; text: string } | null>(null)
  const by = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  const boxes = [...new Set(books.map((b) => b.box ?? '').filter(Boolean))].sort(by)
  const characters = [...new Set(books.map((b) => b.character ?? '').filter(Boolean))].sort(by)
  /** A name typed in other capitals than one already used is that same box or character. */
  const same = (typed: string, known: string[]) => {
    const tidy = typed.replace(/\s+/g, ' ').trim()
    return known.find((k) => k.toLowerCase() === tidy.toLowerCase()) ?? tidy
  }
  const n = picked.size
  const count = `${n.toLocaleString('en-US')} ${n === 1 ? 'book' : 'books'}`

  async function apply(change: { box?: string | null; character?: string | null }, done: string) {
    setBusy(true)
    setNote(null)
    try {
      const { error } = await organizeBooks([...picked], change)
      setNote(error ? { good: false, text: error } : { good: true, text: done })
      if (!error) onClear()
    } catch {
      setNote({ good: false, text: 'That did not go through. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel organize" id="organize">
      <div className="acts">
        <b id="picked-count">{n ? `${count} selected` : 'Tap the books you want to move'}</b>
        <button className="btn ghost small" type="button" disabled={busy || shown === 0} onClick={onAll}>Select all {shown.toLocaleString('en-US')} shown</button>
        {n ? <button className="btn ghost small" type="button" disabled={busy} onClick={onClear}>Clear selection</button> : null}
      </div>
      <div className="organize-rows">
        <div className="field">
          <label htmlFor="org-box">Storage location (box)</label>
          <div className="acts">
            <input id="org-box" list="org-boxes" value={box} maxLength={40} placeholder="Long box 1" onChange={(e) => setBox(e.target.value)} disabled={busy} />
            <datalist id="org-boxes">{boxes.map((b) => <option key={b} value={b} />)}</datalist>
            <button className="btn small" type="button" disabled={busy || !n || !box.trim()} onClick={() => void apply({ box: same(box, boxes) }, `Put ${count} in ${same(box, boxes)}.`)}>Put in this box</button>
            <button className="btn ghost small" type="button" disabled={busy || !n} onClick={() => void apply({ box: null }, `Took ${count} out of their box.`)}>Take out of box</button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="org-under">Character or team</label>
          <div className="acts">
            <input id="org-under" list="org-characters" value={under} maxLength={40} placeholder="Spider-Man" onChange={(e) => setUnder(e.target.value)} disabled={busy} />
            <datalist id="org-characters">{characters.map((c) => <option key={c} value={c} />)}</datalist>
            <button className="btn small" type="button" disabled={busy || !n || !under.trim()} onClick={() => void apply({ character: same(under, characters) }, `Filed ${count} under ${same(under, characters)}.`)}>File under this</button>
            <button className="btn ghost small" type="button" disabled={busy || !n} onClick={() => void apply({ character: null }, `Longbox now picks the character for ${count} from the title.`)}>Let Longbox choose</button>
          </div>
        </div>
      </div>
      {note ? <p className={note.good ? 'note good' : 'note bad'} role={note.good ? 'status' : 'alert'}>{note.text}</p> : null}
      <p className="muted small">
        Tip: search for a title, press &quot;Select all shown&quot;, then choose the box. Group the page &quot;By box&quot; or
        &quot;By character&quot; to see the result. Only you see your boxes.
      </p>
    </div>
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
