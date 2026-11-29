'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { seriesAnchor, titleKey } from '@/lib/series'

/**
 * Starts tracking a catalog series. With `forKey` it is matched to a series the
 * member already has; without, it is added as a new series to collect.
 */
export async function trackSeries(catalogId: number, forKey: string, forTitle: string) {
  const { supabase, userId } = await requireUser()
  const { data: found } = await supabase.from('catalog_series').select('id, name').eq('id', catalogId).maybeSingle()
  if (!found) redirect('/catalog?error=gone')

  const key = forKey || titleKey(found.name)
  const { error } = await supabase.from('series_runs').upsert({
    owner_id: userId,
    title_key: key,
    title: (forTitle || found.name).slice(0, 120),
    catalog_series_id: found.id,
    // A match shows the whole series. The member can narrow it again afterwards.
    first_issue: null,
    last_issue: null,
    auto_matched: false,
    updated_at: new Date().toISOString(),
  })
  // The member has chosen for themselves, so Longbox may match this series again later if it is ever cleared.
  if (!error) await supabase.from('series_match_declines').delete().eq('owner_id', userId).eq('title_key', key)
  if (error) {
    console.error('trackSeries failed', error)
    redirect('/catalog?error=save')
  }
  redirect(`/series?open=${encodeURIComponent(key)}#${seriesAnchor(key)}`)
}
