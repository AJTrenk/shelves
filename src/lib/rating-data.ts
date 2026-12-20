import type { SupabaseClient } from '@supabase/supabase-js'
import { oneEach, rankAll, type Rating } from '@/lib/ratings'
import { allRows } from '@/lib/supabase/all-rows'

/** A rating with the copy it was made from, while the member still has that book. */
export type RatedRow = Rating & {
  book_id: string | null
  book: { id: string; publisher: string | null; year: number | null; photo_front: string | null; stock_cover: string | null } | null
}

/** Every rating the member has made, best first, each with its score and place. One per comic. */
export async function loadRatings(supabase: SupabaseClient, userId: string) {
  const { data, error } = await allRows<RatedRow & { rank: number | string }>((from, to) =>
    supabase
      .from('comic_ratings')
      .select('id, book_id, title, issue, title_key, issue_key, tier, rank, book:books(id, publisher, year, photo_front, stock_cover)')
      .eq('owner_id', userId)
      .order('tier')
      .order('rank')
      .order('id')
      .range(from, to),
  )
  if (error) {
    console.error('comic_ratings read failed', error)
    return []
  }
  return rankAll(oneEach((data ?? []).map((r) => ({ ...r, rank: Number(r.rank) }) as RatedRow)))
}
