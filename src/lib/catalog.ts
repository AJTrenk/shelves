import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { GcdError, getGcdPublisherName, getGcdSeries, searchGcdSeries } from '@/lib/gcd'
import { rankSeries, type CatalogSeries } from '@/lib/gcd-parse'
import { titleKey } from '@/lib/series'
import { createAdminClient } from '@/lib/supabase/server'

// The shared catalog. A series is looked up in the Grand Comics Database the
// first time any member searches for it, then kept in Longbox's own database
// for everyone. Only this file writes to the catalog, with the secret key.

export const CATALOG_COLUMNS = 'id, name, name_key, publisher_id, publisher, country, language, year_began, year_ended, format, issues, issue_count, legacy_offset'

/** Results shown for one search. */
const SHOWN = 40
/** A repeated search is answered from Longbox's own copy for this long. */
const SEARCH_FRESH_DAYS = 30
/** Publisher names looked up per search, to stay inside the GCD's request limit. */
const PUBLISHERS_PER_SEARCH = 4
/** New searches allowed per minute across the whole site, for the same reason. */
const SEARCHES_PER_MINUTE = 12

export type CatalogSearch =
  | { ok: true; series: CatalogSeries[]; total: number; /** True when the Grand Comics Database was asked just now. */ fresh: boolean }
  | { ok: false; reason: 'off' | 'busy' | 'down' | 'short' }

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

async function byIds(db: SupabaseClient, ids: number[]) {
  if (!ids.length) return []
  const { data, error } = await db.from('catalog_series').select(CATALOG_COLUMNS).in('id', ids)
  if (error) throw new Error(error.message)
  return data as CatalogSeries[]
}

/** Fills in publisher names the catalog already knows, and looks up to `lookups` it does not. */
async function withPublishers(db: SupabaseClient, series: CatalogSeries[], lookups = PUBLISHERS_PER_SEARCH) {
  const ids = [...new Set(series.map((s) => s.publisher_id).filter((id): id is number => id !== null))]
  const known = new Map<number, string>()
  if (ids.length) {
    const { data } = await db.from('catalog_publishers').select('id, name').in('id', ids)
    for (const p of data ?? []) known.set(p.id, p.name)
  }
  // Series are already best-first, so the names looked up are the ones a member is most likely to need.
  const unknown = ids.filter((id) => !known.has(id)).slice(0, lookups)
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
export async function searchCatalog(name: string, year: number | null, publisherLookups = PUBLISHERS_PER_SEARCH): Promise<CatalogSearch> {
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
    // Names learned since the search was saved are filled in; nothing new is looked up.
    const found = await withPublishers(db, await byIds(db, cached.series_ids), 0)
    return { ok: true, series: rankSeries(found, query).slice(0, SHOWN), total: cached.total, fresh: false }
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

  const ranked = await withPublishers(db, rankSeries(result.series, query).slice(0, SHOWN), publisherLookups)
  const now = new Date().toISOString()
  if (ranked.length) {
    const { error } = await db.from('catalog_series').upsert(ranked.map((s) => ({ ...s, fetched_at: now })))
    if (error) throw new Error(error.message)
  }
  await db.from('catalog_searches').upsert({ query_key: queryKey, series_ids: ranked.map((s) => s.id), total: result.total, fetched_at: now })
  return { ok: true, series: ranked, total: result.total, fresh: true }
}

/** Looks up the publisher names of a few series (for telling look-alike series apart) and keeps them. */
export async function namePublishers(series: CatalogSeries[], lookups = 3) {
  const db = createAdminClient()
  if (!db) return series
  const named = await withPublishers(db, series, lookups)
  for (const s of named) {
    const before = series.find((x) => x.id === s.id)
    if (s.publisher && before && !before.publisher) await db.from('catalog_series').update({ publisher: s.publisher }).eq('id', s.id)
  }
  return named
}

/**
 * The series Longbox already holds for searches by these series names, keyed
 * by title key. A name that has been searched and found nothing has an empty
 * list; a name never searched is absent. Reads Longbox's own copy only; the
 * Grand Comics Database is not asked.
 */
export async function savedCandidates(keys: string[]) {
  const found = new Map<string, CatalogSeries[]>()
  const db = createAdminClient()
  if (!db || !keys.length) return found
  // A series may also have been searched with its words run together (see joinedTitle).
  // "iron man 2024" is the key of "Iron Man (2024)", which is searched as Iron Man in 2024.
  const wanted = keys.slice(0, 200)
  const searchOf = (key: string) => {
    const m = /^(.+) ((?:19|20)\d{2})$/.exec(key)
    return m ? { name: m[1], year: m[2] } : { name: key, year: '' }
  }
  const queryKeys = [...new Set(wanted.flatMap((key) => {
    const { name, year } = searchOf(key)
    return [`${key}|`, `${key.replace(/ /g, '')}|`, `${name}|${year}`, `${name.replace(/ /g, '')}|${year}`]
  }))]
  const { data: searches } = await db.from('catalog_searches').select('query_key, series_ids').in('query_key', queryKeys)
  const ids = [...new Set((searches ?? []).flatMap((s) => s.series_ids as number[]))]
  const byId = new Map<number, CatalogSeries>()
  for (let i = 0; i < ids.length; i += 200) {
    for (const s of await withPublishers(db, await byIds(db, ids.slice(i, i + 200)), 0)) byId.set(s.id, s)
  }
  const bySearch = new Map((searches ?? []).map((s) => [String(s.query_key), s.series_ids as number[]]))
  for (const key of wanted) {
    const { name, year } = searchOf(key)
    const main = bySearch.get(`${key}|`) ?? bySearch.get(`${name}|${year}`)
    if (!main) continue // never searched
    const all = [...new Set([...main, ...(bySearch.get(`${key.replace(/ /g, '')}|`) ?? []), ...(bySearch.get(`${name}|${year}`) ?? []), ...(bySearch.get(`${name.replace(/ /g, '')}|${year}`) ?? [])])]
    found.set(key, all.map((id) => byId.get(id)).filter((s): s is CatalogSeries => Boolean(s)))
  }
  return found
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
