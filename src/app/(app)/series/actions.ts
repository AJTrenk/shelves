'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { autoMatch } from '@/lib/auto-match'
import { refreshCatalogSeries } from '@/lib/catalog'
import { loadSeries } from '@/lib/collection'
import { MAX_RUN, seriesAnchor } from '@/lib/series'

/** Back to the series page with this series open and scrolled to. */
const back = (key: string, note = '') => redirect(`/series?open=${encodeURIComponent(key)}${note}#${seriesAnchor(key)}`)

/** Sets the run the member is collecting, for example issues 1 to 50. */
export async function saveRun(key: string, title: string, form: FormData) {
  const { supabase, userId } = await requireUser()
  const first = parseInt(String(form.get('first')), 10)
  const last = parseInt(String(form.get('last')), 10)
  if (!(first >= 0) || !(last >= first) || last - first >= MAX_RUN) back(key, '&error=run')

  const { error } = await supabase
    .from('series_runs')
    .upsert({ owner_id: userId, title_key: key, title: title.slice(0, 120), first_issue: first, last_issue: last, updated_at: new Date().toISOString() })
  if (error) console.error('saveRun failed', error)
  back(key, error ? '&error=save' : '')
}

/**
 * Drops the first and last issue the member typed. A series matched to the
 * catalog goes back to the whole catalog run; any other goes back to being
 * worked out from what the member owns.
 */
export async function clearRun(key: string) {
  const { supabase, userId } = await requireUser()
  const { data: run } = await supabase.from('series_runs').select('catalog_series_id').eq('owner_id', userId).eq('title_key', key).maybeSingle()
  const { error } = run?.catalog_series_id
    ? await supabase.from('series_runs').update({ first_issue: null, last_issue: null }).eq('owner_id', userId).eq('title_key', key)
    : await supabase.from('series_runs').delete().eq('owner_id', userId).eq('title_key', key)
  if (error) console.error('clearRun failed', error)
  back(key, error ? '&error=save' : '')
}

/** Tries to match every series that has no catalog match yet. */
export async function matchMySeries() {
  const { supabase, userId } = await requireUser()
  let note: string
  try {
    const { matched, unsure, left, stopped } = await autoMatch(supabase, userId)
    note = `matched=${matched}&unsure=${unsure}&left=${left}${stopped ? `&error=catalog-${stopped}` : ''}`
  } catch (problem) {
    console.error('matchMySeries failed', problem)
    note = 'error=save'
  }
  redirect(`/series?${note}`)
}

/** Removes the catalog match. A first and last issue the member typed stay. */
export async function unmatchCatalog(key: string) {
  const { supabase, userId } = await requireUser()
  // Remembered, so Longbox does not match this series again by itself.
  await supabase.from('series_match_declines').upsert({ owner_id: userId, title_key: key }, { ignoreDuplicates: true })
  const { data: run } = await supabase.from('series_runs').select('first_issue').eq('owner_id', userId).eq('title_key', key).maybeSingle()
  const { error } =
    run && run.first_issue !== null
      ? await supabase.from('series_runs').update({ catalog_series_id: null }).eq('owner_id', userId).eq('title_key', key)
      : await supabase.from('series_runs').delete().eq('owner_id', userId).eq('title_key', key)
  if (error) console.error('unmatchCatalog failed', error)
  back(key, error ? '&error=save' : '')
}

/** Checks the Grand Comics Database for new issues of a matched series. */
export async function checkForNewIssues(key: string, catalogId: number) {
  await requireUser()
  const outcome = await refreshCatalogSeries(catalogId)
  back(key, outcome === 'updated' || outcome === 'fresh' ? `&checked=${outcome}` : `&error=catalog-${outcome}`)
}

/** Puts one missing issue, or every missing issue of the series, on the wishlist. */
export async function wishMissing(key: string, form: FormData) {
  const { supabase, userId } = await requireUser()
  // The list of missing issues is worked out again here, never taken from the browser.
  const series = (await loadSeries(supabase, userId)).find((s) => s.key === key)
  const asked = String(form.get('issue'))
  const issues = (series?.missing ?? []).filter((issue) => asked === 'all' || issue === asked).slice(0, 500)
  if (series && issues.length) {
    const { error } = await supabase.from('wishlist').upsert(
      issues.map((issue) => ({ owner_id: userId, title_key: key, title: series.title, issue, publisher: series.publisher })),
      { onConflict: 'owner_id,title_key,issue', ignoreDuplicates: true },
    )
    if (error) {
      console.error('wishMissing failed', error)
      back(key, '&error=save')
    }
  }
  back(key)
}
