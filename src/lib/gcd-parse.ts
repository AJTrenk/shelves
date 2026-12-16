// Turns Grand Comics Database API answers into the few fields Longbox keeps.
// The GCD says its field formats may still change, so nothing here assumes a
// field is present or well-formed.

import { issueKey, titleKey } from '@/lib/series'

export type CatalogSeries = {
  id: number
  name: string
  name_key: string
  publisher_id: number | null
  /** The publisher's name, once it has been looked up. */
  publisher: string | null
  country: string | null
  language: string | null
  year_began: number | null
  year_ended: number | null
  format: string | null
  /** Issue numbers in order, with variant covers and reprints folded into one entry. */
  issues: string[]
  issue_count: number
  /** For a series whose issues carry legacy numbers ("2 (672)"): legacy number minus issue number. */
  legacy_offset?: number | null
}

/**
 * The number in a GCD address such as ".../api/series/7096/". The GCD adds
 * "?format=json" to the addresses in its answers, so anything after the
 * number's slash is ignored.
 */
export function idFromUrl(url: unknown, kind: 'series' | 'publisher' | 'issue') {
  const match = typeof url === 'string' ? new RegExp(`/api/${kind}/(\\d+)/?(?:[?#].*)?$`).exec(url) : null
  return match ? Number(match[1]) : null
}

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const year = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1800 && v <= 2200 ? v : null)

/**
 * "1 [Jim Lee Variant Cover]", "1 [Second Printing]" and "1" are one issue: 1.
 * "[nn]" and "[Foil Cover]" have no number, so they are left out.
 */
export function issuesFromDescriptors(descriptors: unknown): string[] {
  const seen = new Set<string>()
  for (const d of Array.isArray(descriptors) ? descriptors : []) {
    if (typeof d !== 'string') continue
    const key = issueKey(d)
    if (key) seen.add(key)
  }
  return [...seen].slice(0, 5000)
}

/** "2 (672)" and "3 (673)": the gap of 670 between an issue and its legacy number, when every numbered issue agrees. */
export function legacyOffset(descriptors: unknown): number | null {
  const gaps = new Set<number>()
  for (const d of Array.isArray(descriptors) ? descriptors : []) {
    const m = typeof d === 'string' ? /^(\d+)\s*\((?:lgy\s*#?\s*)?(\d+)\)/i.exec(d.trim()) : null
    if (m) gaps.add(Number(m[2]) - Number(m[1]))
  }
  const [gap] = gaps
  return gaps.size === 1 && gap > 0 ? gap : null
}

export function parseSeries(raw: unknown): CatalogSeries | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const id = idFromUrl(r.api_url, 'series')
  const name = text(r.name, 200)
  if (id === null || !name) return null
  const issues = issuesFromDescriptors(r.issue_descriptors)
  return {
    id,
    name,
    name_key: titleKey(name),
    publisher_id: idFromUrl(r.publisher, 'publisher'),
    publisher: null,
    country: text(r.country, 8),
    language: text(r.language, 8),
    year_began: year(r.year_began),
    year_ended: year(r.year_ended),
    format: text(r.publishing_format, 80),
    issues,
    issue_count: issues.length,
    legacy_offset: legacyOffset(r.issue_descriptors),
  }
}

/**
 * Best matches first: the same name as typed, then English-language and US
 * series (most members collect those), then longer runs.
 */
export function rankSeries(series: CatalogSeries[], query: string) {
  const wanted = titleKey(query)
  const score = (s: CatalogSeries) =>
    (s.name_key === wanted ? 8 : s.name_key.startsWith(wanted) ? 2 : 0) + (s.language === 'en' ? 4 : 0) + (s.country === 'us' ? 1 : 0)
  return [...series].sort((a, b) => score(b) - score(a) || b.issue_count - a.issue_count || a.name.localeCompare(b.name))
}

/**
 * Which catalog issue each issue number of a series is. The GCD lists a
 * series' issues and their descriptions side by side, the regular cover before
 * its variants, so the first issue under a number is the one to ask about.
 */
export function issueIdsFromSeries(raw: unknown): Record<string, number> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const urls = Array.isArray(r.active_issues) ? r.active_issues : []
  const descriptors = Array.isArray(r.issue_descriptors) ? r.issue_descriptors : []
  const ids: Record<string, number> = {}
  if (urls.length !== descriptors.length) return ids
  for (let i = 0; i < urls.length && i < 20000; i++) {
    const key = typeof descriptors[i] === 'string' ? issueKey(descriptors[i] as string) : ''
    const id = idFromUrl(urls[i], 'issue')
    if (key && id !== null && !(key in ids)) ids[key] = id
  }
  return ids
}

/** What the catalog says about one issue: the year on its cover, its cover price in US cents, and the day it went on sale. */
export type CatalogIssue = { year: number | null; cover_price_cents: number | null; on_sale: string | null; cover_url: string | null }

/** A cover scan on the catalog's own picture server. Nothing else is ever shown as a stock cover. */
export const STOCK_COVER = /^https:\/\/files[0-9]*\.comics\.org\/[A-Za-z0-9_./-]+$/

/** Reads a GCD issue: key_date "2026-03-00", price "5.99 USD" (or "0.12 USD; 0.15 CAD"), on_sale_date "2026-01-28". */
export function parseIssue(raw: unknown): CatalogIssue {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const dated = typeof r.key_date === 'string' ? /^(\d{4})-/.exec(r.key_date) : null
  const sold = typeof r.on_sale_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.on_sale_date) ? r.on_sale_date : null
  const yearOf = dated ? Number(dated[1]) : sold ? Number(sold.slice(0, 4)) : null
  const usd = typeof r.price === 'string' ? /(\d{1,4}(?:\.\d{1,2})?)\s*USD/i.exec(r.price) : null
  const cents = usd ? Math.round(Number(usd[1]) * 100) : null
  return {
    year: yearOf !== null && yearOf >= 1900 && yearOf <= 2100 ? yearOf : null,
    cover_price_cents: cents !== null && cents > 0 && cents <= 100_000 ? cents : null,
    on_sale: sold,
    cover_url: typeof r.cover === 'string' && STOCK_COVER.test(r.cover) ? r.cover : null,
  }
}
