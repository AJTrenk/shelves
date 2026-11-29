// Decides which catalog series a member's books belong to. Pure logic, so it
// can be tested without the catalog.

import { rankSeries, type CatalogSeries } from '@/lib/gcd-parse'
import { issueNumber, titleKey } from '@/lib/series'

/** What Longbox knows about a member's copies of one series. */
export type Owned = {
  title: string
  /** Issue keys of the copies they own: "1", "7", "annual 1". */
  issues: string[]
  publisher: string | null
  /** Cover years the member entered, if any. */
  years: number[]
}

export type SeriesPick = {
  /** The one catalog series that fits, or null when none or several do. */
  match: CatalogSeries | null
  /** The series still in the running, best first, for the member to choose from. */
  finalists: CatalogSeries[]
  /** True when looking up the finalists' publisher names could settle it. */
  needsPublishers: boolean
}

/** "Cyber Force" and "Cyberforce" are the same name. */
export const compactKey = (title: string) => titleKey(title).replace(/ /g, '')

/**
 * A second spelling worth searching the catalog for when the first finds
 * nothing: a short title with its words run together. Null when there is none.
 */
export function joinedTitle(title: string) {
  const key = titleKey(title)
  const words = key.split(' ').length
  return words >= 2 && words <= 3 && compactKey(title).length >= 5 ? compactKey(title) : null
}

/** Finalists offered to the member when Longbox cannot decide. */
const OFFERED = 4

/** "Dark Horse Comics" and "Dark Horse" are the same publisher. */
const publisherKey = (name: string) =>
  ` ${titleKey(name).replace(/\b(comics?|comix|publishing|publications|entertainment|press|inc|llc|group)\b/g, ' ').replace(/\s+/g, ' ').trim()} `

export function samePublisher(a: string | null, b: string | null) {
  if (!a || !b) return false
  const [x, y] = [publisherKey(a), publisherKey(b)]
  return x.trim().length > 0 && y.trim().length > 0 && (x.includes(y) || y.includes(x))
}

/**
 * A series fits when it has the same name and lists every numbered issue the
 * member owns. Among those, English-language and US series come first, a year
 * the member entered must fall inside the series' run, and the publisher
 * settles a tie. Longbox matches only when exactly one series is left.
 */
export function pickSeries(candidates: CatalogSeries[], owned: Owned): SeriesPick {
  const key = compactKey(owned.title)
  const numbered = owned.issues.filter((issue) => issueNumber(issue) !== null)
  let pool = candidates.filter((s) => s.name_key.replace(/ /g, '') === key && s.issue_count > 0 && numbered.every((issue) => s.issues.includes(issue)))

  const prefer = (test: (s: CatalogSeries) => boolean) => {
    const kept = pool.filter(test)
    if (kept.length) pool = kept
  }
  prefer((s) => s.language === 'en')
  prefer((s) => s.country === 'us')

  if (owned.years.length) {
    // A year off by one is common (cover date against sale date).
    const inRun = pool.filter((s) => owned.years.every((y) => (s.year_began === null || y >= s.year_began - 1) && (s.year_ended === null || y <= s.year_ended + 1)))
    // The member's year rules every series out: offer them all, match none.
    if (!inRun.length) return { match: null, finalists: rankSeries(pool, owned.title).slice(0, OFFERED), needsPublishers: false }
    pool = inRun
  }

  let needsPublishers = false
  if (pool.length > 1 && owned.publisher) {
    // Only trust the publisher once every series in the running has a name to compare.
    if (pool.some((s) => s.publisher === null && s.publisher_id !== null)) needsPublishers = true
    else prefer((s) => samePublisher(s.publisher, owned.publisher))
  }

  const finalists = rankSeries(pool, owned.title).slice(0, OFFERED)
  return { match: pool.length === 1 ? pool[0] : null, finalists, needsPublishers }
}

/** Gathers a member's books into what `pickSeries` needs, per series. */
export function ownedBySeries(books: { title: string; issue: string; publisher: string | null; year: number | null }[], issueKeyOf: (issue: string) => string) {
  const groups = new Map<string, Owned & { publishers: Map<string, number> }>()
  for (const book of books) {
    const key = titleKey(book.title)
    const group = groups.get(key) ?? { title: book.title, issues: [] as string[], publisher: null, years: [] as number[], publishers: new Map<string, number>() }
    const issue = issueKeyOf(book.issue)
    if (issue && !group.issues.includes(issue)) group.issues.push(issue)
    if (book.year && !group.years.includes(book.year)) group.years.push(book.year)
    if (book.publisher) group.publishers.set(book.publisher, (group.publishers.get(book.publisher) ?? 0) + 1)
    groups.set(key, group)
  }
  const result = new Map<string, Owned>()
  for (const [key, { publishers, ...owned }] of groups) {
    const top = [...publishers].sort((a, b) => b[1] - a[1])[0]
    result.set(key, { ...owned, publisher: top ? top[0] : null })
  }
  return result
}
