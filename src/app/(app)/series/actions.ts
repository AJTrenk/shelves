'use server'

import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { autoMatch } from '@/lib/auto-match'
import { refreshCatalogSeries } from '@/lib/catalog'
import { fillFromCatalog, keptIssues, matchThenFill } from '@/lib/catalog-fill'
import { loadSeries } from '@/lib/collection'
import { toCents } from '@/lib/books'
import { fromAnotherRun, issueKey, MAX_RUN, seriesAnchor, splitVolume, titleKey, withVolume } from '@/lib/series'
import { allRows } from '@/lib/supabase/all-rows'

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

/** Fills in blank years and cover prices from the catalog, a few books at a time. */
export async function fillMyBooks() {
  const { supabase, userId } = await requireUser()
  let note: string
  try {
    const { filled, checked, left, stopped } = await fillFromCatalog(supabase, userId, { max: 10 })
    note = `filled=${filled}&looked=${checked}&waiting=${left}${stopped ? `&error=catalog-${stopped}` : ''}`
  } catch (problem) {
    console.error('fillMyBooks failed', problem)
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

/** Marks a series as one the member is not collecting: its missing issues stop counting. */
export async function skipSeries(key: string) {
  const { supabase, userId } = await requireUser()
  const title_key = key.slice(0, 120)
  if (!title_key) redirect('/series')
  const { error } = await supabase.from('series_skips').upsert({ owner_id: userId, title_key }, { onConflict: 'owner_id,title_key', ignoreDuplicates: true })
  if (error) console.error('skipSeries failed', error)
  redirect(`/series?${error ? 'error=save' : `skipped=${encodeURIComponent(title_key)}`}#not-collecting`)
}

/** Starts collecting a series again. */
export async function unskipSeries(key: string) {
  const { supabase, userId } = await requireUser()
  const { error } = await supabase.from('series_skips').delete().eq('owner_id', userId).eq('title_key', key)
  if (error) console.error('unskipSeries failed', error)
  back(key, error ? '&error=save' : '')
}

/**
 * Lists every book the member owns in one series for sale, each at the price
 * typed beside it on the list page. A book whose price is left blank is left
 * as it is.
 */
export async function listSeries(key: string, form: FormData) {
  const { supabase, userId } = await requireUser()
  const { data, error } = await allRows((from, to) => supabase.from('books').select('id, title').eq('owner_id', userId).order('id').range(from, to))
  if (error) redirect(`/series/list?key=${encodeURIComponent(key)}&error=save`)
  const mine = ((data ?? []) as { id: string; title: string }[]).filter((b) => titleKey(b.title) === key)
  const trade = form.get('trade') === 'on'
  const priced = mine.map((b) => ({ id: b.id, cents: toCents(form.get(`p_${b.id}`)) })).filter((b) => b.cents >= 100)
  let failed = 0
  // A few at a time, so a long series does not open hundreds of connections at once.
  for (let i = 0; i < priced.length; i += 10) {
    const results = await Promise.all(
      priced.slice(i, i + 10).map((b) =>
        supabase.from('books').update({ for_sale: true, ask_cents: b.cents, ...(trade ? { for_trade: true } : {}) }).eq('id', b.id).eq('owner_id', userId),
      ),
    )
    failed += results.filter((r) => r.error).length
  }
  if (failed) console.error('listSeries: some books were not listed', failed)
  back(key, `&listed=${priced.length - failed}${failed ? '&error=save' : ''}`)
}

/**
 * Moves the ticked books of one title into a series of their own, for a
 * member who owns two runs of the same title (the 2024 Iron Man and the 2026
 * Iron Man). The year the other run began goes on the moved books' title,
 * "Iron Man (2024)", which is how Longbox tells the two apart everywhere.
 *
 * On the moved books, a year, cover price or stock cover equal to what the
 * catalog holds for that issue of the old run was filled in from it, so it is
 * cleared; the new run fills it in again once it is matched.
 */
export async function splitSeries(key: string, form: FormData) {
  const { supabase, userId } = await requireUser()
  const fail = (why: string) => redirect(`/series/split?key=${encodeURIComponent(key)}&error=${why}`)
  const year = parseInt(String(form.get('year')), 10)
  if (!(year >= 1900 && year <= new Date().getFullYear() + 1)) fail('year')
  const ticked = new Set(form.getAll('book').map(String).filter((id) => /^[0-9a-f-]{36}$/i.test(id)))
  if (!ticked.size) fail('none')

  const [booksQuery, runQuery] = await Promise.all([
    allRows((from, to) => supabase.from('books').select('id, title, issue, year, cover_price_cents, stock_cover, variant, catalog_filled').eq('owner_id', userId).order('id').range(from, to)),
    supabase.from('series_runs').select('catalog_series_id').eq('owner_id', userId).eq('title_key', key).maybeSingle(),
  ])
  if (booksQuery.error) throw new Error(booksQuery.error.message)
  type Row = { id: string; title: string; issue: string; year: number | null; cover_price_cents: number | null; stock_cover: string | null; variant: string | null; catalog_filled: string[] | null }
  const mine = (booksQuery.data as Row[]).filter((b) => titleKey(b.title) === key)
  const moving = mine.filter((b) => ticked.has(b.id))
  if (!moving.length) fail('none')
  if (moving.length === mine.length) fail('all')
  if (moving.every((b) => splitVolume(b.title).year === year)) fail('same')

  const seriesId = (runQuery.data?.catalog_series_id as number | null | undefined) ?? null
  const entries = seriesId ? (await keptIssues([seriesId])).get(seriesId) : undefined
  const newKey = titleKey(withVolume(moving[0].title, year))
  let failed = false
  for (let i = 0; i < moving.length; i += 10) {
    const results = await Promise.all(
      moving.slice(i, i + 10).map((b) => {
        const entry = entries?.get(issueKey(b.issue))
        const title = withVolume(b.title, year)
        // Longbox never fills in a book that disagrees with the catalog's issue, so on such a book the cover price is the member's own.
        const own = fromAnotherRun(b, entry)
        return supabase
          .from('books')
          .update({
            title,
            title_key: titleKey(title),
            year: b.catalog_filled?.includes('year') || (entry && entry.year !== null && b.year === entry.year) ? null : b.year,
            cover_price_cents: b.catalog_filled?.includes('cover') || (entry && !own && entry.cover_price_cents !== null && b.cover_price_cents === entry.cover_price_cents) ? null : b.cover_price_cents,
            stock_cover: b.catalog_filled?.includes('stock') || (entry && entry.cover_url !== null && b.stock_cover === entry.cover_url) ? null : b.stock_cover,
            catalog_filled: [],
            run_year: year,
            // So the run they now belong to is asked about them.
            catalog_checked_at: null,
          })
          .eq('id', b.id)
          .eq('owner_id', userId)
      }),
    )
    for (const r of results) {
      if (r.error) {
        console.error('splitSeries failed', r.error)
        failed = true
      }
    }
  }
  if (failed) fail('save')
  // Once the answer has gone back: match the new series to the catalog and fill its books in.
  after(() => matchThenFill(supabase, userId, newKey, 6))
  redirect(`/series?open=${encodeURIComponent(newKey)}&split=${moving.length}#${seriesAnchor(newKey)}`)
}
