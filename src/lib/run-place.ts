import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { savedCandidates } from '@/lib/catalog'
import { chooseRun, mostCommon, type NewCopy, type Placement, type RunCandidate, type RunGroup } from '@/lib/runs'
import { issueNumber, splitVolume, titleKey } from '@/lib/series'

/**
 * Where a book the member is adding belongs among their runs of that title.
 * Reads only what Longbox already holds: the member's books and series, and
 * the catalog series saved from earlier searches. The Grand Comics Database
 * is not asked, so this never slows a save down. Never throws: when anything
 * cannot be read, the book stays where its title puts it.
 */
export async function placeInRun(supabase: SupabaseClient, userId: string, copy: NewCopy): Promise<Placement> {
  const stay: Placement = { title: copy.title, issue: copy.issue, legacy: copy.legacy, runYear: copy.runYear, apart: null, why: null }
  try {
    const baseKey = titleKey(splitVolume(copy.title).base)
    if (baseKey.length < 2) return stay
    // "iron man" and "iron man 2024": the plain title and the ones that name a run.
    const family = (key: string | null) => key === baseKey || (key !== null && key.startsWith(`${baseKey} `) && /^(19|20)\d\d$/.test(key.slice(baseKey.length + 1)))
    const like = `${baseKey.replace(/[%_\\]/g, '')}%`
    const [books, runs] = await Promise.all([
      supabase.from('books').select('title, title_key, issue, legacy_number').eq('owner_id', userId).like('title_key', like).limit(3000),
      supabase.from('series_runs').select('title_key, catalog:catalog_series(year_began, year_ended, issues, legacy_offset)').eq('owner_id', userId).like('title_key', like),
    ])
    if (books.error || runs.error) throw new Error((books.error ?? runs.error)?.message)
    type Row = { title: string; title_key: string | null; issue: string; legacy_number: number | null }
    type Matched = { year_began: number | null; year_ended: number | null; issues: string[] | null; legacy_offset: number | null }
    const matched = new Map(((runs.data ?? []) as unknown as { title_key: string; catalog: Matched | null }[]).map((r) => [r.title_key, r.catalog]))
    const byKey = new Map<string, Row[]>()
    for (const b of (books.data ?? []) as Row[]) {
      const key = b.title_key ?? titleKey(b.title)
      if (family(key)) byKey.set(key, [...(byKey.get(key) ?? []), b])
    }
    const groups: RunGroup[] = [...byKey].map(([key, mine]) => {
      const c = matched.get(key) ?? null
      const gaps = mine.flatMap((b) => {
        const n = issueNumber(b.issue)
        return b.legacy_number !== null && n !== null && b.legacy_number > n ? [b.legacy_number - n] : []
      })
      return { title: mine[0].title, volumeYear: splitVolume(mine[0].title).year, began: c?.year_began ?? null, ended: c?.year_ended ?? null, issues: c?.issues ?? null, offset: c?.legacy_offset ?? mostCommon(gaps) }
    })
    if (!groups.length) return stay
    const saved = (await savedCandidates([baseKey])).get(baseKey) ?? []
    const catalog: RunCandidate[] = saved.filter((s) => s.name_key === baseKey && (s.language === null || s.language === 'en')).map((s) => ({ year_began: s.year_began, year_ended: s.year_ended, issues: s.issues, legacy_offset: s.legacy_offset ?? null }))
    return chooseRun(copy, groups, catalog)
  } catch (problem) {
    console.error('placeInRun failed', problem)
    return stay
  }
}
