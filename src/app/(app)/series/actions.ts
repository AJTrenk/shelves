'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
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

/** Goes back to working the run out from what the member owns. */
export async function clearRun(key: string) {
  const { supabase, userId } = await requireUser()
  const { error } = await supabase.from('series_runs').delete().eq('owner_id', userId).eq('title_key', key)
  if (error) console.error('clearRun failed', error)
  back(key, error ? '&error=save' : '')
}

/** Puts one missing issue, or every missing issue of the series, on the wishlist. */
export async function wishMissing(key: string, form: FormData) {
  const { supabase, userId } = await requireUser()
  // The list of missing issues is worked out again here, never taken from the browser.
  const series = (await loadSeries(supabase, userId)).find((s) => s.key === key)
  const asked = String(form.get('issue'))
  const issues = (series?.missing ?? []).filter((n) => asked === 'all' || String(n) === asked).slice(0, 500)
  if (series && issues.length) {
    const { error } = await supabase.from('wishlist').upsert(
      issues.map((n) => ({ owner_id: userId, title_key: key, title: series.title, issue: String(n), publisher: series.publisher })),
      { onConflict: 'owner_id,title_key,issue', ignoreDuplicates: true },
    )
    if (error) {
      console.error('wishMissing failed', error)
      back(key, '&error=save')
    }
  }
  back(key)
}
