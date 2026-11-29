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

/** A member's runs, each with the catalog series it is matched to (if any). */
export const RUN_COLUMNS =
  'title_key, title, first_issue, last_issue, auto_matched, catalog:catalog_series(id, name, publisher, year_began, year_ended, issues, fetched_at)'

/** The member's books grouped into series, with missing issues worked out. */
export async function loadSeries(supabase: SupabaseClient, userId: string) {
  const [books, runs] = await Promise.all([
    supabase.from('books').select('id, title, issue, publisher, year').eq('owner_id', userId).limit(5000),
    supabase.from('series_runs').select(RUN_COLUMNS).eq('owner_id', userId),
  ])
  if (books.error) throw new Error(books.error.message)
  if (runs.error) throw new Error(runs.error.message)
  return buildSeries(books.data as SeriesBook[], runs.data as unknown as Run[])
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
