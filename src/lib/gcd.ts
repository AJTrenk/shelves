import 'server-only'
import { idFromUrl, issueIdsFromSeries, parseIssue, parseSeries, type CatalogSeries } from '@/lib/gcd-parse'
import { titleKey } from '@/lib/series'

// Talks to the Grand Comics Database API (https://www.comics.org/api/).
// It is run by volunteers and limits how often it can be called: 30 requests
// an hour without an account, more with one. Longbox therefore asks once per
// series and keeps the answer (see catalog.ts).

const BASE = (process.env.GCD_API_URL ?? 'https://www.comics.org/api').replace(/\/$/, '')

/** 'busy' when the GCD's request limit is reached; 'down' for any other failure. */
export class GcdError extends Error {
  constructor(public reason: 'busy' | 'down') {
    super(`Grand Comics Database: ${reason}`)
  }
}

async function get(url: string): Promise<Record<string, unknown> | null> {
  const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'Longbox comic collection tracker' }
  // A free GCD account raises the request limit. Optional.
  const { GCD_USERNAME: user, GCD_PASSWORD: password } = process.env
  if (user && password) headers.Authorization = 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64')

  let response: Response
  try {
    response = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(12_000) })
  } catch {
    throw new GcdError('down')
  }
  if (response.status === 404) return null
  if (response.status === 429) throw new GcdError('busy')
  if (!response.ok) throw new GcdError('down')
  try {
    return (await response.json()) as Record<string, unknown>
  } catch {
    throw new GcdError('down')
  }
}

/** How far a search reads on, past its usual pages, to reach the series with exactly the name asked for. */
const DEEP_PAGES = 7

/** How the GCD orders names: "The Invincible Iron Man" files under I. */
const sortKey = (name: string) => titleKey(name).replace(/^(the|an|a) /, '')

/**
 * Series whose name contains `name`, optionally only those that began in `year`.
 *
 * The GCD answers a hundred at a time, in name order. A well-known name is
 * part of hundreds of series names ("Iron Man" is in 461), and the series
 * called exactly that sit deep in the list, after "Avengers / Iron Man" and
 * "Invincible Iron Man". So the search reads past its usual `maxPages` until
 * the list has gone beyond the name itself.
 */
export async function searchGcdSeries(name: string, year: number | null, maxPages = 2) {
  // The GCD looks for the words inside a series name, and files Marvel's 2023 series as "Avengers",
  // not "The Avengers". Asking without the leading article finds the series under either name.
  const words = name.trim().replace(/^(the|an|a)\s+(?=\S)/i, '')
  const path = `/series/name/${encodeURIComponent(words)}/${year ? `year/${year}/` : ''}`
  const series: CatalogSeries[] = []
  const wanted = sortKey(name)
  const pastTheName = () => series.length > 0 && sortKey(series[series.length - 1].name) > wanted
  let total = 0
  let url: string | null = `${BASE}${path}?format=json`
  for (let page = 0; url && (page < maxPages || (page < DEEP_PAGES && !pastTheName())); page++) {
    const body: Record<string, unknown> | null = await get(url)
    if (!body) break
    total = typeof body.count === 'number' ? body.count : total
    const results = Array.isArray(body.results) ? body.results : []
    for (const raw of results) {
      const parsed = parseSeries(raw)
      if (parsed) series.push(parsed)
    }
    // Matches came back but none could be read: the GCD has changed its format.
    // Say so, instead of telling the member there is no such series.
    if (results.length && !series.length) {
      console.error('Grand Comics Database answer could not be read', JSON.stringify(results[0]).slice(0, 400))
      throw new GcdError('down')
    }
    // Only follow a "next page" address that stays on the GCD API.
    url = typeof body.next === 'string' && body.next.startsWith(BASE) ? body.next : null
  }
  return { series, total: Math.max(total, series.length) }
}

export async function getGcdSeries(id: number) {
  return parseSeries(await get(`${BASE}/series/${id}/?format=json`))
}

/** Which catalog issue each issue number of the series is. Null when the series is not there. */
export async function getGcdIssueIds(seriesId: number) {
  const body = await get(`${BASE}/series/${seriesId}/?format=json`)
  return body ? issueIdsFromSeries(body) : null
}

/** One issue's cover year, cover price and on-sale day. Null when the issue is not there. */
export async function getGcdIssue(id: number) {
  const body = await get(`${BASE}/issue/${id}/?format=json`)
  return body ? parseIssue(body) : null
}

export async function getGcdPublisherName(id: number) {
  const body = await get(`${BASE}/publisher/${id}/?format=json`)
  const sameId = body && idFromUrl(body.api_url, 'publisher') === id
  return sameId && typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 120) : null
}
