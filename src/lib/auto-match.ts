import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { namePublishers, searchCatalog } from '@/lib/catalog'
import { compactKey, joinedTitle, ownedBySeries, pickSeries } from '@/lib/match'
import { issueKey, splitVolume } from '@/lib/series'
import { allRows } from '@/lib/supabase/all-rows'

// Matches a member's series to the catalog without being asked, so missing
// issues show up by themselves. Longbox only matches when exactly one catalog
// series fits (see match.ts); anything less certain is left for the member.

export type AutoMatchOutcome = {
  matched: number
  /** Series where none, or more than one, catalog series fits. */
  unsure: number
  /** Series not reached this time. */
  left: number
  /** Set when the catalog could not be asked. */
  stopped: 'off' | 'busy' | 'down' | null
}

/** New catalog searches per run, to stay inside the Grand Comics Database's request limit. */
const FRESH_PER_RUN = 6
/** Series looked at per run, however many searches Longbox already holds. */
const SERIES_PER_RUN = 300

export async function autoMatch(supabase: SupabaseClient, userId: string, onlyKey?: string): Promise<AutoMatchOutcome> {
  const outcome: AutoMatchOutcome = { matched: 0, unsure: 0, left: 0, stopped: null }
  const [books, runs, declines, skips] = await Promise.all([
    allRows((from, to) => supabase.from('books').select('title, issue, publisher, year, cover_price_cents, catalog_filled').eq('owner_id', userId).order('id').range(from, to)),
    supabase.from('series_runs').select('title_key, catalog_series_id').eq('owner_id', userId),
    supabase.from('series_match_declines').select('title_key').eq('owner_id', userId),
    supabase.from('series_skips').select('title_key').eq('owner_id', userId),
  ])
  if (books.error || runs.error || declines.error) throw new Error((books.error ?? runs.error ?? declines.error)?.message)

  const skip = new Set([
    ...(runs.data ?? []).filter((r) => r.catalog_series_id !== null).map((r) => r.title_key as string),
    ...(declines.data ?? []).map((d) => d.title_key as string),
    // Series the member is not collecting are not worth a catalog search.
    ...(skips.data ?? []).map((d) => d.title_key as string),
  ])
  // A year or price the catalog wrote on a book is left out: it would only confirm the match it came from.
  const own = ((books.data ?? []) as { title: string; issue: string; publisher: string | null; year: number | null; cover_price_cents: number | null; catalog_filled: string[] | null }[]).map((b) => ({ ...b, year: b.catalog_filled?.includes('year') ? null : b.year, cover_price_cents: b.catalog_filled?.includes('cover') ? null : b.cover_price_cents }))
  const owned = ownedBySeries(own, issueKey)
  const todo = [...owned.keys()].filter((key) => !skip.has(key) && (!onlyKey || key === onlyKey)).slice(0, SERIES_PER_RUN)
  let fresh = 0

  for (const [index, key] of todo.entries()) {
    outcome.left = todo.length - index
    if (fresh >= FRESH_PER_RUN) break
    const mine = owned.get(key)!
    // A title that names its run ("Iron Man (2024)") is searched by the name and the year the run began.
    const volume = splitVolume(mine.title)
    const found = await searchCatalog(volume.base, volume.year, 0)
    if (!found.ok && found.reason !== 'short') {
      outcome.stopped = found.reason
      break
    }
    outcome.left--
    if (!found.ok) {
      outcome.unsure++
      continue
    }
    if (found.fresh) fresh++
    let series = found.series
    // Nothing by that name: the catalog may write it as one word ("Cyberforce" for "Cyber Force").
    const joined = joinedTitle(volume.base)
    if (joined && !series.some((s) => s.name_key.replace(/ /g, '') === compactKey(volume.base))) {
      const again = await searchCatalog(joined, volume.year, 0)
      if (again.ok) {
        if (again.fresh) fresh++
        series = [...series, ...again.series.filter((s) => !series.some((x) => x.id === s.id))]
      }
    }
    let pick = pickSeries(series, mine)
    if (pick.needsPublishers) {
      const named = new Map((await namePublishers(pick.finalists)).map((s) => [s.id, s]))
      pick = pickSeries(series.map((s) => named.get(s.id) ?? s), mine)
    }
    if (!pick.match) {
      outcome.unsure++
      continue
    }
    // One more question to the catalog, so the member can see whose series it is.
    if (!pick.match.publisher && pick.match.publisher_id !== null) await namePublishers([pick.match], 1)
    // A match shows the whole series: every issue the member does not own counts as missing.
    // A first and last issue set before the match are dropped; the member can narrow it again.
    const { error } = await supabase.from('series_runs').upsert({
      owner_id: userId,
      title_key: key,
      title: mine.title.slice(0, 120),
      catalog_series_id: pick.match.id,
      first_issue: null,
      last_issue: null,
      auto_matched: true,
      updated_at: new Date().toISOString(),
    })
    if (error) throw new Error(error.message)
    outcome.matched++
  }
  return outcome
}
