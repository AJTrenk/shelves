import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { BookGrid, type GridBook } from '@/components/book-grid'
import { aiGradesLeft } from '@/lib/allowance'
import { requireUser } from '@/lib/auth'
import { AI_MONTHLY_ALLOWANCE, money, type Book } from '@/lib/books'
import { photoUrl } from '@/lib/env'

export const metadata: Metadata = { title: 'My shelf' }

export default function ShelfPage() {
  return (
    <Suspense fallback={<p className="muted">Loading your shelf</p>}>
      <Shelf />
    </Suspense>
  )
}

type Row = Pick<
  Book,
  'id' | 'title' | 'issue' | 'publisher' | 'year' | 'grade' | 'grade_source' | 'value_cents' | 'paid_cents' | 'for_sale' | 'ask_cents' | 'for_trade' | 'photo_front'
>

async function Shelf() {
  const { supabase, userId } = await requireUser()
  const [booksQuery, left, profileQuery] = await Promise.all([
    supabase
      .from('books')
      .select('id, title, issue, publisher, year, grade, grade_source, value_cents, paid_cents, for_sale, ask_cents, for_trade, photo_front')
      .eq('owner_id', userId)
      .order('created_at', { ascending: false })
      .limit(5000),
    aiGradesLeft(supabase, userId),
    supabase.from('profiles').select('handle').eq('id', userId).maybeSingle(),
  ])
  if (booksQuery.error) throw new Error(booksQuery.error.message)
  const rows = booksQuery.data as Row[]

  let total = 0, paid = 0, gradeSum = 0, listed = 0
  const byPublisher = new Map<string, number>()
  for (const b of rows) {
    total += b.value_cents
    paid += b.paid_cents
    gradeSum += Number(b.grade)
    if (b.for_sale || b.for_trade) listed++
    const key = b.publisher || 'Other'
    byPublisher.set(key, (byPublisher.get(key) ?? 0) + b.value_cents)
  }
  const publishers = [...byPublisher].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const gain = total - paid

  const books: GridBook[] = rows.map((b) => ({
    id: b.id,
    title: b.title,
    issue: b.issue,
    publisher: b.publisher,
    year: b.year,
    grade: Number(b.grade),
    source: b.grade_source,
    photo: photoUrl(b.photo_front),
    askCents: b.for_sale ? b.ask_cents : null,
    forTrade: b.for_trade,
    valueCents: b.value_cents,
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
            Adds up the value you entered for each book. Market prices arrive when a price feed is connected.
          </p>
        </div>
        <div className="panel">
          <div className="tiles">
            <div className="tile">
              <span className="lbl">Average grade</span>
              <b>{rows.length ? (gradeSum / rows.length).toFixed(1) : '0.0'}</b>
            </div>
            <div className="tile">
              <span className="lbl">Listed</span>
              <b>{listed}</b>
            </div>
            <div className="tile wide">
              <span className="lbl">Free AI grades left this month</span>
              <b>{left} <span>of {AI_MONTHLY_ALLOWANCE}</span></b>
            </div>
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
        <div className="toolbar">
          <h2>My shelf</h2>
          <span className="muted small" style={{ marginRight: 'auto' }}>
            {profileQuery.data ? `Member name: ${profileQuery.data.handle}` : null}
          </span>
          <Link className="btn key" href="/add">Add a book</Link>
        </div>
        <BookGrid books={books} variant="shelf" empty="Your shelf is empty. Add your first book to get started." />
      </section>
    </>
  )
}
