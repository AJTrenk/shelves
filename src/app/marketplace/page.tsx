import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { Suspense } from 'react'
import { Cover, Stamp } from '@/components/book-bits'
import { PublicHeader } from '@/components/public-header'
import { bookName, money, variantLabel, type GradeSource } from '@/lib/books'
import { photoUrl } from '@/lib/env'
import { createClient } from '@/lib/supabase/server'
import { SiteFooter } from '@/components/legal'

// The Marketplace as anyone can see it, with no login: every book a member
// has listed for sale or trade. Making an offer, following a listing and
// messaging the seller need an account, and members get the full version at
// /market (proxy.ts sends them there).

export const metadata: Metadata = {
  title: 'Comics for sale and trade',
  description: 'Comic books listed for sale or trade by Longbox collectors, each with a photo of the copy and its condition. Browse without an account; sign up free to make an offer.',
  alternates: { canonical: '/marketplace' },
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

type Card = { id: string; seller: string; title: string; issue: string; publisher: string | null; year: number | null; variant: string | null; grade: number | null; grade_source: GradeSource | null; ask_cents: number | null; for_trade: boolean; photo_front: string | null; stock_cover: string | null }

export default function PublicMarketplace(props: Props) {
  return (
    <>
      <PublicHeader />
      <main className="wrap">
        <section className="stack">
          <h1>Marketplace</h1>
          <p className="muted" style={{ maxWidth: '62ch' }}>
            Comics that Longbox members have listed for sale or trade. Every listing shows the seller&apos;s own photo of the copy where they
            added one, and its condition. <Link href="/login?mode=signup">Sign up free</Link> to make an offer or message a seller.
          </p>
        </section>
        <Suspense fallback={<p className="muted">Loading the listings</p>}>
          <Listings {...props} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  )
}

async function Listings({ searchParams }: Props) {
  const query = await searchParams
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 80) : ''
  // Listings change by the minute: they are read for each visit, never ahead of time.
  await connection()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('listings')
    .select('id, seller, title, issue, publisher, year, variant, grade, grade_source, ask_cents, for_trade, photo_front, stock_cover')
    .order('updated_at', { ascending: false })
    .limit(400)
  if (error) console.error('public marketplace failed', error)
  const all = (data ?? []) as Card[]
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = words.length ? all.filter((l) => words.every((w) => `${l.title} #${l.issue} ${l.publisher ?? ''} ${l.seller}`.toLowerCase().includes(w))) : all

  return (
    <section className="stack" id="public-listings">
      <form className="toolbar" action="/marketplace" role="search">
        <input id="pm-q" type="search" name="q" aria-label="Search the listings" defaultValue={q} placeholder="Search title, issue, publisher or seller" style={{ maxWidth: 360 }} />
        <button className="btn ghost small" type="submit">Search</button>
        {q ? <Link className="btn ghost small" href="/marketplace">Show all</Link> : null}
      </form>
      <p className="muted small" role="status">
        {shown.length === 1 ? '1 listing' : `${shown.length} listings`}
        {q ? ` for "${q}"` : ''}
      </p>
      {shown.length ? (
        <div className="grid">
          {shown.map((l) => (
            <div className="book" key={l.id}>
              <Stamp grade={l.grade === null ? null : Number(l.grade)} source={l.grade_source} />
              <Link className="book-in" href={`/marketplace/${l.id}`}>
                <Cover book={l} src={photoUrl(l.photo_front)} stock={l.stock_cover} />
                <span className="t">{bookName(l)}</span>
                {l.variant ? <span className="muted small">{variantLabel(l.variant)}</span> : null}
                <span className="m">
                  <span className="num">{l.ask_cents ? money(l.ask_cents) : 'Trade only'}</span>
                  <span className="muted small">{l.seller}</span>
                </span>
              </Link>
            </div>
          ))}
        </div>
      ) : (
        <p className="empty">{q ? 'No listing matches that search.' : 'Nothing is listed yet. Members list books from their own collections.'}</p>
      )}
    </section>
  )
}
