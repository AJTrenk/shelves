import type { Metadata } from 'next'
import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import type { Book } from '@/lib/books'
import { photoUrl } from '@/lib/env'
import { loadRatings } from '@/lib/rating-data'
import { isTier, ratingKey } from '@/lib/ratings'
import { issueKey, titleKey } from '@/lib/series'
import { allRows } from '@/lib/supabase/all-rows'
import { RatingsBoard, type Comic, type RankedRow } from './board'

export const metadata: Metadata = { title: 'My ratings' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function RatingsPage(props: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading your ratings</p>}>
      <Ratings {...props} />
    </Suspense>
  )
}

/** How many comics still to rate are sent to the page at once. The rest follow as these are rated. */
const QUEUE = 300

type Row = Pick<Book, 'id' | 'title' | 'issue' | 'publisher' | 'year' | 'photo_front' | 'stock_cover'>

async function Ratings({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  const [booksQuery, ranked] = await Promise.all([
    allRows<Row>((from, to) =>
      supabase
        .from('books')
        .select('id, title, issue, publisher, year, photo_front, stock_cover')
        .eq('owner_id', userId)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
    ),
    loadRatings(supabase, userId),
  ])
  if (booksQuery.error) throw new Error(booksQuery.error.message)

  // A rating is of the comic, so copies of one issue are one entry: the copy with a photo, if any has one.
  const comics = new Map<string, Comic>()
  const keyOfBook = new Map<string, string>()
  for (const b of booksQuery.data ?? []) {
    const key = ratingKey({ title_key: titleKey(b.title), issue_key: issueKey(b.issue) })
    keyOfBook.set(b.id, key)
    const have = comics.get(key)
    if (!have || (!have.photo && b.photo_front)) {
      comics.set(key, { key, bookId: b.id, title: b.title, issue: b.issue, publisher: b.publisher, year: b.year, photo: photoUrl(b.photo_front), stock: b.stock_cover ?? null })
    }
  }

  const rows: RankedRow[] = ranked.map((r) => {
    const key = ratingKey(r)
    const comic = comics.get(key)
    return {
      id: r.id,
      key,
      tier: r.tier,
      score: r.score,
      place: r.place,
      // Null once the book has left the collection: the rating stays, but cannot be made again.
      bookId: comic?.bookId ?? null,
      title: r.title,
      issue: r.issue,
      publisher: comic?.publisher ?? r.book?.publisher ?? null,
      year: comic?.year ?? r.book?.year ?? null,
      photo: comic?.photo ?? null,
      stock: comic?.stock ?? null,
    }
  })
  const rated = new Set(rows.map((r) => r.key))
  const waiting = [...comics.values()].filter((c) => !rated.has(c.key))

  // Arriving from a book's page: that comic is rated first, with the answer already given there.
  const asked = typeof query.rate === 'string' ? keyOfBook.get(query.rate) : undefined
  const start = asked ? comics.get(asked) ?? null : null
  const tier = Number(query.tier)
  const queue = waiting.slice(0, QUEUE)
  if (start && !rated.has(start.key) && !queue.includes(start)) queue.unshift(start)

  return <RatingsBoard rows={rows} queue={queue} waiting={waiting.length} owned={comics.size} start={start} startTier={start && isTier(tier) ? tier : null} />
}
