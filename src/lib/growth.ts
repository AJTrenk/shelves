import { bookValue } from '@/lib/books'

export type GrowthPoint = { t: number; v: number }

const DAY = 86_400_000

/**
 * Running totals for the dashboard charts: how many books the member had, and
 * what they are worth, after each day a book was added. Value uses today's figure for every book, since the site does not
 * keep past values, and books since sold or removed are not in it.
 */
export function collectionGrowth(books: { created_at: string; value_cents: number; paid_cents: number; cover_price_cents?: number | null; longbox_cents?: number | null }[]) {
  const count: GrowthPoint[] = [], worth: GrowthPoint[] = []
  const end = Date.now()
  let total = 0
  // Oldest first whatever order they arrived in, and never later than now.
  const dated = books.map((b) => ({ b, at: Math.min(new Date(b.created_at).getTime() || end, end) })).sort((x, y) => x.at - y.at)
  dated.forEach(({ b, at }, i) => {
    total += bookValue(b).cents
    const day = Math.floor(at / DAY) * DAY
    if (count.length && count[count.length - 1].t === day) {
      count[count.length - 1].v = i + 1
      worth[worth.length - 1].v = total
    } else {
      count.push({ t: day, v: i + 1 })
      worth.push({ t: day, v: total })
    }
  })
  return { count, worth, total, end }
}
