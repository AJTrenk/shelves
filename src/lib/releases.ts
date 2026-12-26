import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { titleKey } from '@/lib/series'

// The release calendar comes from Metron (https://metron.cloud), a volunteer
// comic database whose data is CC BY-SA 4.0. It needs a free account, set in
// METRON_USERNAME and METRON_PASSWORD. It allows 20 requests a minute and
// 5,000 a day, and asks that answers be kept, so each week is fetched at most
// twice a day and saved in the release_weeks table for every member.

const BASE = (process.env.METRON_API_URL ?? 'https://metron.cloud/api').replace(/\/$/, '')
const WEEKS_AHEAD = 5
const MAX_PAGES = 6

/** Whether the site has a Metron account to fetch releases with. */
export const releasesOn = () => Boolean(process.env.METRON_USERNAME && process.env.METRON_PASSWORD)

/**
 * One upcoming issue: series name `s` and its key `k`, the year the series
 * began `y`, issue number `n`, the day it reaches shops `d`. Where Metron gives
 * them, the cover date `c`, the address of its cover picture `i` and Metron's
 * own number for the issue `m` are kept too.
 */
export type Release = { s: string; k: string; y: number | null; n: string; d: string; c?: string; i?: string; m?: number }

const iso = (d: Date) => d.toISOString().slice(0, 10)

/** The Mondays of this week and the weeks after it, as "2026-11-30". */
export function comingWeeks(now = new Date(), count = WEEKS_AHEAD) {
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
  return Array.from({ length: count }, (_, i) => iso(new Date(monday.getTime() + i * 7 * 86_400_000)))
}

/** One issue from Metron's list, cut down to what the calendar shows. Null if it cannot be read. */
export function parseRelease(raw: unknown): Release | null {
  const item = raw as { id?: unknown; series?: { name?: unknown; year_began?: unknown }; number?: unknown; issue?: unknown; store_date?: unknown; cover_date?: unknown; image?: unknown } | null
  const date = typeof item?.store_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.store_date) ? item.store_date : null
  // "Captain America (2025) #18" when the series is not given on its own.
  const fromName = typeof item?.issue === 'string' ? item.issue.match(/^(.*?)\s*(?:\((\d{4})\))?\s*#\s*(\S+)$/) : null
  const name = typeof item?.series?.name === 'string' ? item.series.name.trim() : (fromName?.[1]?.trim() ?? '')
  const number = typeof item?.number === 'string' || typeof item?.number === 'number' ? String(item.number).trim() : (fromName?.[3] ?? '')
  const year = Number(item?.series?.year_began ?? fromName?.[2])
  if (!date || !name || !number) return null
  const cover = typeof item?.cover_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.cover_date) ? item.cover_date : undefined
  const image = typeof item?.image === 'string' && /^https:\/\/[^\s"'<>]{8,300}$/.test(item.image) ? item.image : undefined
  return { s: name.slice(0, 120), k: titleKey(name), y: Number.isInteger(year) && year > 1900 ? year : null, n: number.slice(0, 12), d: date, ...(cover ? { c: cover } : {}), ...(image ? { i: image } : {}), ...(Number.isInteger(item?.id) && (item?.id as number) > 0 ? { m: item?.id as number } : {}) }
}

async function fetchWeek(weekStart: string): Promise<Release[]> {
  const end = iso(new Date(new Date(`${weekStart}T00:00:00Z`).getTime() + 6 * 86_400_000))
  const auth = 'Basic ' + Buffer.from(`${process.env.METRON_USERNAME}:${process.env.METRON_PASSWORD}`).toString('base64')
  const out: Release[] = []
  let url: string | null = `${BASE}/issue/?store_date_range_after=${weekStart}&store_date_range_before=${end}`
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const response: Response = await fetch(url, {
      headers: { Accept: 'application/json', Authorization: auth, 'User-Agent': 'Longbox comic collection tracker' },
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    })
    if (!response.ok) throw new Error(`Metron answered ${response.status}`)
    const body = (await response.json()) as { next?: unknown; results?: unknown }
    const results = Array.isArray(body.results) ? body.results : []
    const read = results.map(parseRelease).filter((r): r is Release => r !== null)
    // Issues came back but none could be read: Metron has changed its format. Keep what is saved.
    if (results.length && !read.length) throw new Error(`Metron answer could not be read: ${JSON.stringify(results[0]).slice(0, 300)}`)
    out.push(...read)
    // Only ever follow a next page on Metron itself.
    const next = typeof body.next === 'string' && URL.canParse(body.next) ? body.next : null
    url = next && new URL(next).host === new URL(BASE).host ? next : null
  }
  return out
}

/**
 * Brings the saved calendar up to date. `admin` is the server-only client.
 * Fetches at most two weeks per call, each at most once every 12 hours, and
 * never throws: a failure leaves the saved copy as it was.
 */
export async function refreshReleases(admin: SupabaseClient) {
  if (!releasesOn()) return
  let fetched = 0
  for (const week of comingWeeks()) {
    if (fetched >= 2) break
    const { data: mine, error } = await admin.rpc('claim_release_week', { p_week: week })
    if (error) return console.error('claim_release_week failed', error)
    if (!mine) continue
    fetched++
    try {
      const issues = await fetchWeek(week)
      await admin.from('release_weeks').update({ issues, fetched_at: new Date().toISOString() }).eq('week_start', week)
    } catch (problem) {
      console.error('Release calendar fetch failed', week, problem)
    }
  }
}

/**
 * Whether a release belongs to a series the member follows. An annual or a
 * giant-size special comes out under its own name ("Daredevil Annual",
 * "Giant-Size Daredevil"), so it counts when the member follows the series it
 * is an annual of.
 */
export function follows(keys: Set<string>, key: string) {
  if (keys.has(key)) return true
  const parent = key.replace(/ annual( \d{4})?$/, '').replace(/^giant size /, '')
  return parent !== key && parent.length > 1 && keys.has(parent)
}

/**
 * This week's and the coming weeks' issues, soonest first: every one, or only those in the series whose keys
 * are given. One line per issue,
 * however many covers it has. Issues that reached shops earlier this week stay on, so a member can mark them bought.
 */
export async function loadReleases(supabase: SupabaseClient, keys: Set<string> | null, now = new Date()) {
  const weeks = comingWeeks(now)
  const { data, error } = await supabase.from('release_weeks').select('week_start, issues, fetched_at').in('week_start', weeks)
  if (error) {
    console.error('release_weeks read failed', error)
    return { releases: [] as Release[], ready: false }
  }
  const rows = data as { week_start: string; issues: Release[] | null; fetched_at: string | null }[]
  const seen = new Set<string>()
  const releases: Release[] = []
  for (const row of rows) {
    for (const r of row.issues ?? []) {
      const id = `${r.k}#${r.y}#${r.n}`
      if ((keys && !follows(keys, r.k)) || r.d < weeks[0] || seen.has(id)) continue
      seen.add(id)
      releases.push(r)
    }
  }
  // By day, then by series the way a shop shelves them: "The Amazing Spider-Man" under A.
  releases.sort((a, b) => a.d.localeCompare(b.d) || a.k.localeCompare(b.k) || a.s.localeCompare(b.s) || a.n.localeCompare(b.n, undefined, { numeric: true }))
  return { releases, ready: rows.some((r) => r.fetched_at) }
}

/** What Metron says about one issue beyond the calendar line: its page there, its cover, its price and its variant covers. */
export type ReleaseDetail = { url: string | null; image: string | null; price: string | null; variants: { name: string; price: string | null; image: string | null }[] }

/**
 * An address on Metron's own site, or null. Cover links are only ever made to
 * Metron, whatever an answer or a saved row says.
 */
export function metronLink(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 400 || !URL.canParse(value)) return null
  const url = new URL(value)
  return url.protocol === 'https:' && (url.hostname === 'metron.cloud' || url.hostname.endsWith('.metron.cloud')) ? url.href : null
}

/** A price as Metron gives it ("4.99"), as "$4.99". Null when there is none. */
const dollars = (value: unknown) => {
  const amount = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN
  return Number.isFinite(amount) && amount > 0 && amount < 10_000 ? `$${amount.toFixed(2)}` : null
}

/** One issue's detail from Metron's answer, cut down to what is shown. */
export function parseDetail(raw: unknown): ReleaseDetail {
  const item = (raw ?? {}) as { resource_url?: unknown; image?: unknown; price?: unknown; variants?: unknown }
  const variants = (Array.isArray(item.variants) ? item.variants : []).slice(0, 60).map((v) => {
    const variant = (v ?? {}) as { name?: unknown; price?: unknown; image?: unknown }
    return { name: typeof variant.name === 'string' ? variant.name.trim().slice(0, 140) : '', price: dollars(variant.price), image: metronLink(variant.image) }
  })
  return { url: metronLink(item.resource_url), image: metronLink(item.image), price: dollars(item.price), variants }
}

/** Asks Metron for one issue. Throws when Metron cannot be reached or says no. */
export async function fetchDetail(issueId: number): Promise<ReleaseDetail> {
  const response = await fetch(`${BASE}/issue/${issueId}/`, {
    headers: { Accept: 'application/json', Authorization: 'Basic ' + Buffer.from(`${process.env.METRON_USERNAME}:${process.env.METRON_PASSWORD}`).toString('base64'), 'User-Agent': 'Longbox comic collection tracker' },
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new Error(`Metron answered ${response.status}`)
  return parseDetail(await response.json())
}
