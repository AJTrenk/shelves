import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { buildSeries, type Run, type SeriesBook } from '@/lib/series'

export type Wish = {
  id: string
  title_key: string
  title: string
  issue: string
  publisher: string | null
  note: string | null
  max_cents: number | null
}

/** How a wishlist entry is matched to a book: same series, same issue. */
export const wishKey = (titleKeyValue: string, issue: string) => `${titleKeyValue}#${issue.trim().replace(/^#/, '').toLowerCase()}`

/** The member's books grouped into series, with missing issues worked out. */
export async function loadSeries(supabase: SupabaseClient, userId: string) {
  const [books, runs] = await Promise.all([
    supabase.from('books').select('id, title, issue, publisher').eq('owner_id', userId).limit(5000),
    supabase.from('series_runs').select('title_key, title, first_issue, last_issue').eq('owner_id', userId),
  ])
  if (books.error) throw new Error(books.error.message)
  if (runs.error) throw new Error(runs.error.message)
  return buildSeries(books.data as SeriesBook[], runs.data as Run[])
}

export async function loadWishlist(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('wishlist')
    .select('id, title_key, title, issue, publisher, note, max_cents')
    .eq('owner_id', userId)
    .limit(2000)
  if (error) throw new Error(error.message)
  return data as Wish[]
}
