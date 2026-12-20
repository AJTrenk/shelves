import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { autoMatch } from '@/lib/auto-match'
import { GcdError, getGcdIssue, getGcdIssueIds } from '@/lib/gcd'
import type { CatalogIssue } from '@/lib/gcd-parse'
import { fromAnotherRun, issueKey, titleKey } from '@/lib/series'
import { createAdminClient } from '@/lib/supabase/server'
import { matchTitles } from '@/lib/share-facts'
import { allRows } from '@/lib/supabase/all-rows'

// Fills in the year and original cover price a member left blank, from the
// catalog, for books in a series that is matched to it. Each book is looked up
// once. What the catalog says about an issue is kept, so only the first member
// with that issue costs a request to the Grand Comics Database.

export type FillOutcome = {
  /** Books that gained a year, a cover price or both. */
  filled: number
  /** Books looked at, whether or not the catalog had anything for them. */
  checked: number
  /** Books still waiting, in matched series. */
  left: number
  /** Set when the catalog could not be asked. */
  stopped: 'off' | 'busy' | 'down' | null
}

type Waiting = { id: string; title: string; issue: string; year: number | null; cover_price_cents: number | null; catalog_checked_at: string | null; photo_front: string | null; stock_cover: string | null; variant: string | null; catalog_filled: string[] | null }

/** A book the catalog could still help with: a blank year or cover price, or no picture, and not looked up yet. */
export const needsCatalog = (b: { year?: number | null; cover_price_cents?: number | null; catalog_checked_at?: string | null; photo_front?: string | null; stock_cover?: string | null }) =>
  !b.catalog_checked_at && (b.year == null || b.cover_price_cents == null || (!b.photo_front && !b.stock_cover))

export async function fillFromCatalog(supabase: SupabaseClient, userId: string, { onlyKey, max = 6 }: { onlyKey?: string; max?: number } = {}): Promise<FillOutcome> {
  const outcome: FillOutcome = { filled: 0, checked: 0, left: 0, stopped: null }
  const db = createAdminClient()
  if (!db) return { ...outcome, stopped: 'off' }
  const [books, runs] = await Promise.all([
    allRows((from, to) => supabase.from('books').select('id, title, issue, year, cover_price_cents, catalog_checked_at, photo_front, stock_cover, variant, catalog_filled').eq('owner_id', userId).is('catalog_checked_at', null).order('id').range(from, to)),
    supabase.from('series_runs').select('title_key, catalog_series_id').eq('owner_id', userId).not('catalog_series_id', 'is', null),
  ])
  if (books.error || runs.error) throw new Error((books.error ?? runs.error)?.message)
  const seriesOf = new Map((runs.data ?? []).filter((r) => r.catalog_series_id != null).map((r) => [r.title_key as string, r.catalog_series_id as number]))
  const waiting = ((books.data ?? []) as Waiting[]).filter((b) => needsCatalog(b) && seriesOf.has(titleKey(b.title)) && (!onlyKey || titleKey(b.title) === onlyKey))
  outcome.left = waiting.length

  const idsBySeries = new Map<number, Record<string, number>>()
  try {
    for (const book of waiting.slice(0, max)) {
      const seriesId = seriesOf.get(titleKey(book.title))!
      if (!idsBySeries.has(seriesId)) {
        const { data: kept } = await db.from('catalog_series').select('id, issue_ids').eq('id', seriesId).limit(1)
        let ids = (kept?.[0]?.issue_ids ?? null) as Record<string, number> | null
        if (!ids) {
          ids = (await getGcdIssueIds(seriesId)) ?? {}
          await db.from('catalog_series').update({ issue_ids: ids }).eq('id', seriesId)
        }
        idsBySeries.set(seriesId, ids)
      }
      const issueId = idsBySeries.get(seriesId)![issueKey(book.issue)]
      let found: CatalogIssue | null = null
      if (issueId) {
        const { data: have } = await db.from('catalog_issues').select('year, cover_price_cents, on_sale, cover_url, cover_seen').eq('gcd_issue_id', issueId).limit(1)
        const kept = have?.[0] as (CatalogIssue & { cover_seen: boolean }) | undefined
        found = kept ?? null
        // An issue saved before covers were kept is asked for once more, but only for a book that needs its cover.
        if (!kept || (!kept.cover_seen && !book.photo_front)) {
          const fresh = await getGcdIssue(issueId)
          if (fresh) {
            found = fresh
            await db.from('catalog_issues').upsert({ gcd_issue_id: issueId, series_id: seriesId, issue_key: issueKey(book.issue), ...fresh, cover_seen: true, fetched_at: new Date().toISOString() })
          }
        }
      }
      // A book whose own year or cover price disagrees with the catalog's issue is from another run
      // of the same title (a 2024 Iron Man #2 at $3.99 filed with the 2026 series). Nothing is
      // filled in from the wrong run: its blanks stay blank.
      if (fromAnotherRun(book, found)) found = null
      // Only blanks are filled: what the member typed, or the cover scan read, stays.
      const year = book.year ?? found?.year ?? null
      const cover = book.cover_price_cents ?? found?.cover_price_cents ?? null
      // The catalog's scan of the cover stands in for a book with no photo. Kept for every book, so it is there if a photo is removed.
      const stock = book.stock_cover ?? found?.cover_url ?? null
      // What came from the catalog is remembered, so it can be taken back if the book turns out to be from another run.
      const filled = [...new Set([...(book.catalog_filled ?? []), ...(year !== book.year ? ['year'] : []), ...(cover !== book.cover_price_cents ? ['cover'] : []), ...(stock !== book.stock_cover ? ['stock'] : [])])]
      const { error } = await supabase.from('books').update({ year, cover_price_cents: cover, stock_cover: stock, catalog_filled: filled, catalog_checked_at: new Date().toISOString() }).eq('id', book.id).eq('owner_id', userId)
      if (error) throw new Error(error.message)
      outcome.checked++
      outcome.left--
      if (year !== book.year || cover !== book.cover_price_cents || (!book.photo_front && stock !== book.stock_cover)) outcome.filled++
    }
  } catch (problem) {
    if (!(problem instanceof GcdError)) throw problem
    outcome.stopped = problem.reason
  }
  return outcome
}

export type IssueEntry = { year: number | null; cover_price_cents: number | null; cover_url: string | null }

/**
 * What Longbox has kept from the catalog about the issues of these series, by
 * series and issue key. Longbox's own copy only: the catalog is not asked.
 */
export async function keptIssues(seriesIds: number[]) {
  const kept = new Map<number, Map<string, IssueEntry>>()
  const db = createAdminClient()
  const ids = [...new Set(seriesIds)].slice(0, 300)
  if (!db || !ids.length) return kept
  const { data, error } = await db.from('catalog_issues').select('series_id, issue_key, year, cover_price_cents, cover_url').in('series_id', ids).limit(20000)
  if (error) console.error('catalog_issues read failed', error)
  for (const row of (data ?? []) as (IssueEntry & { series_id: number; issue_key: string })[]) {
    if (!kept.has(row.series_id)) kept.set(row.series_id, new Map())
    kept.get(row.series_id)!.set(row.issue_key, { year: row.year, cover_price_cents: row.cover_price_cents, cover_url: row.cover_url })
  }
  return kept
}

/**
 * After a book is added: match its series to the catalog, then fill in the
 * year and cover price of the member's books in that series. Meant to run
 * once the answer has gone back to the member; never throws.
 */
export async function matchThenFill(supabase: SupabaseClient, userId: string, key: string, max = 3) {
  try {
    await autoMatch(supabase, userId, key)
    await fillFromCatalog(supabase, userId, { onlyKey: key, max })
  } catch (problem) {
    console.error('Catalog match and fill failed', problem)
  }
  // Then what other members' copies of the same comics say fills any blanks left, theirs and this member's.
  await matchTitles([key])
}
