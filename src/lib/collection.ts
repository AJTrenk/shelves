import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { buildSeries, type Run, type SeriesBook } from '@/lib/series'
import { allRows } from '@/lib/supabase/all-rows'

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
  const [books, runs, skipped] = await Promise.all([
    allRows((from, to) => supabase.from('books').select('id, title, issue, publisher, year, cover_price_cents, catalog_checked_at, photo_front, stock_cover, variant, catalog_filled, legacy_number').eq('owner_id', userId).order('id').range(from, to)),
    supabase.from('series_runs').select(RUN_COLUMNS).eq('owner_id', userId),
    loadSkippedSeries(supabase, userId),
  ])
  if (books.error) throw new Error(books.error.message)
  if (runs.error) throw new Error(runs.error.message)
  return buildSeries(books.data as SeriesBook[], runs.data as unknown as Run[], skipped)
}

/** The keys of the series the member has said they are not collecting. */
export async function loadSkippedSeries(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase.from('series_skips').select('title_key').eq('owner_id', userId).limit(5000)
  if (error) console.error('series_skips read failed', error)
  return new Set(((data ?? []) as { title_key: string }[]).map((s) => s.title_key))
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

/**
 * The Longbox recommended prices on the member's own books, by book. The
 * database only lets a member read prices for books they own.
 */
export async function loadLongboxPrices(supabase: SupabaseClient) {
  const { data, error } = await allRows((from, to) => supabase.from('book_prices').select('book_id, cents').order('book_id').range(from, to))
  if (error) console.error('book_prices read failed', error)
  return new Map(((data ?? []) as { book_id: string; cents: number }[]).map((p) => [p.book_id, p.cents]))
}
