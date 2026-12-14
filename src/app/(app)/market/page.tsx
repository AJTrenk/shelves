import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { BookGrid, type GridBook } from '@/components/book-grid'
import { GoneFollows } from '@/components/gone-follows'
import { requireUser } from '@/lib/auth'
import { markLabels, type Listing } from '@/lib/books'
import { photoUrl } from '@/lib/env'
import { followChange, goneFollows, loadFollows } from '@/lib/follows'
import { isNewTo, loadOffers } from '@/lib/offers'

export const metadata: Metadata = { title: 'Marketplace' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function MarketPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Marketplace</h1>
        <p className="muted lede-sm">
          Books members are offering for sale or trade, yours included. Follow a listing to see when its price drops
          or it changes, or open it to make an offer. <Link href="/shelf">List one of yours</Link>
        </p>
      </section>
      <section className="stack" style={{ gap: 18 }}>
        <Suspense fallback={<p className="muted">Loading listings</p>}>
          <Listings {...props} />
        </Suspense>
      </section>
    </>
  )
}

async function Listings({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  const q = typeof query.q === 'string' ? query.q.slice(0, 140) : ''
  const [{ data, error }, follows] = await Promise.all([
    supabase
      .from('listings')
      .select('id, owner_id, seller, title, issue, publisher, variant, signature, signed_by, remarked, remark_by, year, grade, grade_source, ask_cents, for_trade, photo_front, stock_cover')
      .order('updated_at', { ascending: false })
      .limit(500),
    loadFollows(supabase, userId),
  ])
  if (error) throw new Error(error.message)
  const followed = new Map(follows.map((f) => [f.book_id, f]))
  const offers = await loadOffers(supabase, userId)
  const fresh = offers.filter((o) => isNewTo(o, userId)).length
  const gone = await goneFollows(supabase, follows, new Set((data as Listing[]).map((l) => l.id)))

  const books: GridBook[] = (data as Listing[]).map((l) => ({
    id: l.id,
    title: l.title,
    issue: l.issue,
    publisher: l.publisher,
    variantNote: l.variant,
    marks: markLabels(l),
    year: l.year,
    grade: l.grade === null ? null : Number(l.grade),
    source: l.grade_source,
    photo: photoUrl(l.photo_front),
    stock: l.stock_cover,
    askCents: l.ask_cents,
    forTrade: l.for_trade,
    seller: l.seller,
    mine: l.owner_id === userId,
    // Another member's listing can be followed; the card then says what has changed since.
    follow: l.owner_id === userId ? undefined : { on: followed.has(l.id), change: followed.has(l.id) ? followChange(followed.get(l.id)!, l) : null },
  }))

  return (
    <>
      {offers.length ? (
        <p className={fresh ? 'note good' : 'note'} id="offers-note" role={fresh ? 'status' : undefined}>
          {fresh ? `${fresh} ${fresh === 1 ? 'offer has' : 'offers have'} something new for you. ` : `You have ${offers.length} ${offers.length === 1 ? 'offer' : 'offers'} going. `}
          <Link href="/offers">Open your offers</Link>
        </p>
      ) : null}
      <GoneFollows gone={gone} />
      <BookGrid
        key={q}
        initialQuery={q}
        initialFilter={query.show === 'following' ? 'following' : 'all'}
        books={books}
        variant="market"
        empty="Nobody has listed a book yet. To list one of yours, open your collection and press List books for sale."
      />
    </>
  )
}
