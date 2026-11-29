import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { GcdError, getGcdPublisherName, getGcdSeries, searchGcdSeries } from '@/lib/gcd'
import { rankSeries, type CatalogSeries } from '@/lib/gcd-parse'
import { titleKey } from '@/lib/series'
import { createAdminClient } from '@/lib/supabase/server'

// The shared catalog. A series is looked up in the Grand Comics Database the
// first time any member searches for it, then kept in Longbox's own database
// for everyone. Only this file writes to the catalog, with the secret key.

export const CATALOG_COLUMNS = 'id, name, name_key, publisher_id, publisher, country, language, year_began, year_ended, format, issues, issue_count'

/** Results shown for one search. */
const SHOWN = 40
/** A repeated search is answered from Longbox's own copy for this long. */
const SEARCH_FRESH_DAYS = 30
/** Publisher names looked up per search, to stay inside the GCD's request limit. */
const PUBLISHERS_PER_SEARCH = 4
/** New searches allowed per minute across the whole site, for the same reason. */
const SEARCHES_PER_MINUTE = 12

export type CatalogSearch =
  | { ok: true; series: CatalogSeries[]; total: number }
  | { ok: false; reason: 'off' | 'busy' | 'down' | 'short' }

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

async function byIds(db: SupabaseClient, ids: number[]) {
  if (!ids.length) return []
  const { data, error } = await db.from('catalog_series').select(CATALOG_COLUMNS).in('id', ids)
  if (error) throw new Error(error.message)
  return data as CatalogSeries[]
}

/** Fills in publisher names the catalog already knows, and looks up a few it does not. */
async function withPublishers(db: SupabaseClient, series: CatalogSeries[]) {
  const ids = [...new Set(series.map((s) => s.publisher_id).filter((id): id is number => id !== null))]
  const known = new Map<number, string>()
  if (ids.length) {
    const { data } = await db.from('catalog_publishers').select('id, name').in('id', ids)
    for (const p of data ?? []) known.set(p.id, p.name)
  }
  // Series are already best-first, so the names looked up are the ones a member is most likely to need.
  const unknown = ids.filter((id) => !known.has(id)).slice(0, PUBLISHERS_PER_SEARCH)
  for (const id of unknown) {
    try {
      const name = await getGcdPublisherName(id)
      if (!name) continue
      known.set(id, name)
      await db.from('catalog_publishers').upsert({ id, name, fetched_at: new Date().toISOString() })
    } catch {
      break // the GCD is busy or down: show what we have, without names
    }
  }
  return series.map((s) => ({ ...s, publisher: (s.publisher_id !== null && known.get(s.publisher_id)) || s.publisher }))
}

/** Finds catalog series by name, asking the Grand Comics Database only when Longbox has not seen the search before. */
export async function searchCatalog(name: string, year: number | null): Promise<CatalogSearch> {
  const db = createAdminClient()
  if (!db) return { ok: false, reason: 'off' }
  const query = name.replace(/[/\\?#%]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (titleKey(query).length < 2) return { ok: false, reason: 'short' }
  const queryKey = `${titleKey(query)}|${year ?? ''}`

  const { data: cached } = await db
    .from('catalog_searches')
    .select('series_ids, total')
    .eq('query_key', queryKey)
    .gte('fetched_at', daysAgo(SEARCH_FRESH_DAYS))
    .maybeSingle()
  if (cached) {
    const found = await byIds(db, cached.series_ids)
    return { ok: true, series: rankSeries(found, query).slice(0, SHOWN), total: cached.total }
  }

  const { count: recent } = await db
    .from('catalog_searches')
    .select('query_key', { count: 'exact', head: true })
    .gte('fetched_at', new Date(Date.now() - 60_000).toISOString())
  if ((recent ?? 0) >= SEARCHES_PER_MINUTE) return { ok: false, reason: 'busy' }

  let result
  try {
    result = await searchGcdSeries(query, year)
  } catch (error) {
    console.error('Catalog search failed', error)
    return { ok: false, reason: error instanceof GcdError ? error.reason : 'down' }
  }

  const ranked = await withPublishers(db, rankSeries(result.series, query).slice(0, SHOWN))
  const now = new Date().toISOString()
  if (ranked.length) {
    const { error } = await db.from('catalog_series').upsert(ranked.map((s) => ({ ...s, fetched_at: now })))
    if (error) throw new Error(error.message)
  }
  await db.from('catalog_searches').upsert({ query_key: queryKey, series_ids: ranked.map((s) => s.id), total: result.total, fetched_at: now })
  return { ok: true, series: ranked, total: result.total }
}

/**
 * Re-reads one series from the Grand Comics Database, so a series that is
 * still running picks up its new issues. At most once a day per series.
 */
export async function refreshCatalogSeries(id: number): Promise<'updated' | 'fresh' | 'off' | 'busy' | 'down'> {
  const db = createAdminClient()
  if (!db) return 'off'
  const { data: current } = await db.from('catalog_series').select('publisher, fetched_at').eq('id', id).maybeSingle()
  if (!current) return 'down'
  if (current.fetched_at > daysAgo(1)) return 'fresh'
  try {
    const fresh = await getGcdSeries(id)
    if (!fresh) return 'down'
    const { error } = await db
      .from('catalog_series')
      .update({ ...fresh, publisher: current.publisher, fetched_at: new Date().toISOString() })
      .eq('id', id)
    if (error) throw new Error(error.message)
    return 'updated'
  } catch (error) {
    console.error('Catalog refresh failed', error)
    return error instanceof GcdError ? error.reason : 'down'
  }
}
