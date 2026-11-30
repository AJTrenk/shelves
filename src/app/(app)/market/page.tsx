import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { BookGrid, type GridBook } from '@/components/book-grid'
import { requireUser } from '@/lib/auth'
import { markLabels, type Listing } from '@/lib/books'
import { photoUrl } from '@/lib/env'

export const metadata: Metadata = { title: 'Marketplace' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function MarketPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Marketplace</h1>
        <p className="muted lede-sm">
          Every book members have chosen to offer for sale or trade, yours included. Your own listings are marked, and
          you can change the price or take one down right here. To list more, open{' '}
          <Link href="/shelf">your collection</Link> and press &quot;List books for sale&quot;. Offers, trade proposals
          and messages between members are still being built, so for now this is a place to browse.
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
  const { data, error } = await supabase
    .from('listings')
    .select('id, owner_id, seller, title, issue, publisher, variant, signature, signed_by, remarked, remark_by, year, grade, grade_source, ask_cents, for_trade, photo_front')
    .order('updated_at', { ascending: false })
    .limit(500)
  if (error) throw new Error(error.message)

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
    askCents: l.ask_cents,
    forTrade: l.for_trade,
    seller: l.seller,
    mine: l.owner_id === userId,
  }))

  return (
    <BookGrid
      key={q}
      initialQuery={q}
      books={books}
      variant="market"
      empty="Nobody has listed a book yet. To list one of yours, open your collection and press List books for sale."
    />
  )
}
