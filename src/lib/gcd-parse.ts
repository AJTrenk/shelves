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
}

/**
 * The number in a GCD address such as ".../api/series/7096/". The GCD adds
 * "?format=json" to the addresses in its answers, so anything after the
 * number's slash is ignored.
 */
export function idFromUrl(url: unknown, kind: 'series' | 'publisher') {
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
