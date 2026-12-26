import 'server-only'
import { after, connection } from 'next/server'
import { loadReleases, refreshReleases, releasesOn, type Release } from '@/lib/releases'
import { createAdminClient, createClient } from '@/lib/supabase/server'

/**
 * The release calendar as a visitor sees it: every issue due this week and in
 * the four after it, soonest first. Read for each visit, since "this week"
 * moves, and brought up to date once the page has gone out, so the calendar
 * stays fresh even on a day no member opens their dashboard.
 */
export async function publicReleases(): Promise<{ on: boolean; ready: boolean; releases: Release[]; today: string }> {
  await connection()
  const today = new Date().toISOString().slice(0, 10)
  if (!releasesOn()) return { on: false, ready: false, releases: [], today }
  const supabase = await createClient()
  const { releases, ready } = await loadReleases(supabase, null)
  const admin = createAdminClient()
  if (admin) after(() => refreshReleases(admin))
  return { on: true, ready, releases, today }
}
