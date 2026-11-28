import type { Metadata } from 'next'
import { Suspense } from 'react'
import { BookGrid, type GridBook } from '@/components/book-grid'
import { requireUser } from '@/lib/auth'
import type { Listing } from '@/lib/books'
import { photoUrl } from '@/lib/env'

export const metadata: Metadata = { title: 'Marketplace' }

export default function MarketPage() {
  return (
    <>
      <section className="stack">
        <h1>Marketplace</h1>
        <p className="muted lede-sm">
          Books other members have put up for sale or trade. Listing is free. Offers, trade proposals and messages
          between members are the next thing being built, so for now this is a place to browse.
        </p>
      </section>
      <section className="stack" style={{ gap: 18 }}>
        <Suspense fallback={<p className="muted">Loading listings</p>}>
          <Listings />
        </Suspense>
      </section>
    </>
  )
}

async function Listings() {
  const { supabase, userId } = await requireUser()
  const { data, error } = await supabase
    .from('listings')
    .select('id, seller, title, issue, publisher, year, grade, grade_source, ask_cents, for_trade, photo_front')
    .neq('owner_id', userId)
    .order('updated_at', { ascending: false })
    .limit(500)
  if (error) throw new Error(error.message)

  const books: GridBook[] = (data as Listing[]).map((l) => ({
    id: l.id,
    title: l.title,
    issue: l.issue,
    publisher: l.publisher,
    year: l.year,
    grade: Number(l.grade),
    source: l.grade_source,
    photo: photoUrl(l.photo_front),
    askCents: l.ask_cents,
    forTrade: l.for_trade,
    seller: l.seller,
  }))

  return (
    <BookGrid
      books={books}
      variant="market"
      empty="No other member has listed a book yet. List one of yours from its page on your shelf."
    />
  )
}
