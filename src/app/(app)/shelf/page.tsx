import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { BookGrid, type GridBook } from '@/components/book-grid'
import { requireUser } from '@/lib/auth'
import { isGroup, isSort } from '@/lib/arrange'
import { bookPaid, bookValue, markLabels, money, type Book } from '@/lib/books'
import { filedUnder } from '@/lib/characters'
import { loadLongboxPrices, loadSkippedSeries, RUN_COLUMNS } from '@/lib/collection'
import { photoUrl } from '@/lib/env'
import { loadRatings } from '@/lib/rating-data'
import { ratingKey } from '@/lib/ratings'
import { buildSeries, issueKey, titleKey, type Run } from '@/lib/series'
import { allRows } from '@/lib/supabase/all-rows'

export const metadata: Metadata = { title: 'My collection' }

export default function ShelfPage() {
  return (
    <Suspense fallback={<p className="muted">Loading your collection</p>}>
      <Shelf />
    </Suspense>
  )
}

type Row = Pick<
  Book,
  'id' | 'title' | 'issue' | 'publisher' | 'variant' | 'signature' | 'signed_by' | 'remarked' | 'remark_by' | 'year' | 'grade' | 'grade_source' | 'value_cents' | 'paid_cents' | 'cover_price_cents' | 'for_sale' | 'ask_cents' | 'for_trade' | 'photo_front' | 'stock_cover' | 'box' | 'filed_under'
>

async function Shelf() {
  const { supabase, userId } = await requireUser()
  const [booksQuery, profileQuery, runsQuery, wishQuery, askedQuery, longbox, skipped, arrangedQuery, ratings] = await Promise.all([
    // Newest first. Books added together share a time, so the id settles their order between pages.
    allRows((from, to) =>
      supabase
        .from('books')
        .select('id, title, issue, publisher, variant, signature, signed_by, remarked, remark_by, year, grade, grade_source, value_cents, paid_cents, cover_price_cents, for_sale, ask_cents, for_trade, photo_front, stock_cover, box, filed_under')
        .eq('owner_id', userId)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
    ),
    supabase.from('profiles').select('handle').eq('id', userId).maybeSingle(),
    supabase.from('series_runs').select(RUN_COLUMNS).eq('owner_id', userId),
    supabase.from('wishlist').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
    // Requests to connect that are waiting on this member.
    supabase.from('connections').select('requester_id', { count: 'exact', head: true }).eq('addressee_id', userId).is('accepted_at', null),
    loadLongboxPrices(supabase),
    loadSkippedSeries(supabase, userId),
    // How the member last grouped and sorted this page.
    supabase.from('member_details').select('shelf_group, shelf_sort, shelf_hide_sale').eq('id', userId).maybeSingle(),
    // The member's own ratings, to show on the books and sort by.
    loadRatings(supabase, userId),
  ])
  const asked = askedQuery.count ?? 0
  if (booksQuery.error) throw new Error(booksQuery.error.message)
  // Each book with its Longbox recommended price, where Longbox has set one.
  const rows = (booksQuery.data as Row[]).map((b) => ({ ...b, longbox_cents: longbox.get(b.id) ?? null }))

  let total = 0, paid = 0, graded = 0
  const byPublisher = new Map<string, number>()
  for (const b of rows) {
    const value = bookValue(b).cents
    total += value
    paid += bookPaid(b).cents
    if (b.grade !== null) graded++
    const key = b.publisher || 'Other'
    byPublisher.set(key, (byPublisher.get(key) ?? 0) + value)
  }
  const publishers = [...byPublisher].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const gain = total - paid
  const series = buildSeries(rows, (runsQuery.data ?? []) as unknown as Run[], skipped)
  const missing = series.reduce((sum, s) => sum + s.missing.length, 0)

  // Copies of the same issue are separate books; each card says how many there are.
  const copyKey = (b: Row) => `${titleKey(b.title)}|${issueKey(b.issue)}`
  const copies = new Map<string, number>()
  for (const b of rows) copies.set(copyKey(b), (copies.get(copyKey(b)) ?? 0) + 1)

  const rated = new Map(ratings.map((r) => [ratingKey(r), r]))
  const ratingOf = (b: Row) => rated.get(ratingKey({ title_key: titleKey(b.title), issue_key: issueKey(b.issue) }))

  const books: GridBook[] = rows.map((b) => ({
    id: b.id,
    copies: copies.get(copyKey(b)),
    title: b.title,
    issue: b.issue,
    publisher: b.publisher,
    variantNote: b.variant,
    marks: markLabels(b),
    year: b.year,
    grade: b.grade === null ? null : Number(b.grade),
    source: b.grade_source,
    photo: photoUrl(b.photo_front),
    stock: b.stock_cover,
    askCents: b.for_sale ? b.ask_cents : null,
    forTrade: b.for_trade,
    valueCents: bookValue(b).cents,
    character: filedUnder(b),
    filed: Boolean(b.filed_under?.trim()),
    box: b.box,
    rating: ratingOf(b)?.score ?? null,
    ratingTier: ratingOf(b)?.tier,
  }))

  return (
    <>
      <section className="hero">
        <div className="panel">
          <p className="lbl">Collection value</p>
          <p className="bignum"><span>{money(total)}</span></p>
          <p className="hero-sub">
            <span>{rows.length} {rows.length === 1 ? 'book' : 'books'}</span>
            <span className="muted">Paid {money(paid)}</span>
            {rows.length ? <span className={gain >= 0 ? 'up' : undefined}>{gain >= 0 ? 'Up' : 'Down'} {money(Math.abs(gain))}</span> : null}
          </p>
          <p className="muted small" style={{ marginTop: 10 }}>
            Uses the Longbox recommended price for each book. Where Longbox has not set one yet, it counts your own
            value estimate, then what you paid, then the original cover price.
          </p>
        </div>
        <div className="panel">
          <div className="tiles">
            <div className="tile">
              <span className="lbl">Condition set</span>
              <b>{graded.toLocaleString('en-US')} <span>of {rows.length.toLocaleString('en-US')}</span></b>
            </div>
            <Link className="tile" href="/series">
              <span className="lbl">Series</span>
              <b>{series.length}</b>
            </Link>
            <Link className="tile" href="/series">
              <span className="lbl">Missing issues</span>
              <b>{missing.toLocaleString('en-US')}</b>
            </Link>
            <Link className="tile" href="/wishlist">
              <span className="lbl">Wishlist</span>
              <b>{wishQuery.count ?? 0}</b>
            </Link>
          </div>
          {publishers.length ? (
            <div className="bars">
              <span className="lbl">Value by publisher</span>
              {publishers.map(([name, value]) => (
                <div className="bar" key={name}>
                  <span>{name}</span>
                  <i style={{ width: `${Math.max(2, (value / publishers[0][1]) * 100).toFixed(1)}%` }} />
                  <span className="num">{money(value)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>
      <section className="stack" style={{ gap: 18 }}>
        {asked ? (
          <p className="note good" id="asked" role="status">
            {asked === 1 ? 'A member has asked to connect with you.' : `${asked} members have asked to connect with you.`}{' '}
            <Link href="/connections">See the request{asked === 1 ? '' : 's'}</Link>
          </p>
        ) : null}
        <div className="toolbar">
          <h2>My collection</h2>
          <span className="muted small" style={{ marginRight: 'auto' }}>
            {profileQuery.data ? `Member name: ${profileQuery.data.handle}` : null}
          </span>
          <Link className="btn key" href="/add">Add a book</Link>
        </div>
        <BookGrid
          books={books}
          variant="shelf"
          empty="Your collection is empty. Add your first book to get started."
          arrangement={{ group: isGroup(arrangedQuery.data?.shelf_group) ? arrangedQuery.data.shelf_group : 'none', sort: isSort(arrangedQuery.data?.shelf_sort) ? arrangedQuery.data.shelf_sort : 'new', hideSale: arrangedQuery.data?.shelf_hide_sale === true }}
        />
      </section>
    </>
  )
}
