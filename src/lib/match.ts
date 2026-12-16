// Decides which catalog series a member's books belong to. Pure logic, so it
// can be tested without the catalog.

import { rankSeries, type CatalogSeries } from '@/lib/gcd-parse'
import { issueNumber, splitVolume, titleKey } from '@/lib/series'

/** What Longbox knows about a member's copies of one series. */
export type Owned = {
  title: string
  /** Issue keys of the copies they own: "1", "7", "annual 1". */
  issues: string[]
  publisher: string | null
  /** Cover years the member entered, if any. */
  years: number[]
  /** The highest original cover price on the member's copies, in cents, when one is known. */
  topCoverCents?: number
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
 * the member entered must fall inside the series' run, a modern cover price
 * points to a modern series, and the publisher settles a tie. Longbox matches
 * only when exactly one series is left, and never to a series in another
 * language: a lone foreign reprint is offered as a choice instead.
 */
export function pickSeries(candidates: CatalogSeries[], owned: Owned): SeriesPick {
  // "Iron Man (2024)" is the series called Iron Man that began in 2024.
  const volume = splitVolume(owned.title)
  const key = compactKey(volume.base)
  const numbered = owned.issues.filter((issue) => issueNumber(issue) !== null)
  // A big run may hold a stray: a book filed under its legacy number, or a typo. One issue in
  // twenty may be missing from a series before it is ruled out; a short list has to fit whole.
  const strays = numbered.length >= 10 ? Math.max(1, Math.floor(numbered.length / 20)) : 0
  const missing = (s: CatalogSeries) => numbered.filter((issue) => !listsIssue(s, issue)).length
  let pool = candidates.filter((s) => s.name_key.replace(/ /g, '') === key && s.issue_count > 0 && missing(s) <= strays)

  const prefer = (test: (s: CatalogSeries) => boolean) => {
    const kept = pool.filter(test)
    if (kept.length) pool = kept
  }
  prefer((s) => s.language === 'en')
  prefer((s) => s.country === 'us')

  if (volume.year !== null) {
    // The member named the run by the year it began. Only a series that began then will do
    // (the catalog can be a year out); with none, the choice goes to the member.
    const began = (gap: number) => pool.filter((s) => s.year_began !== null && Math.abs(s.year_began - volume.year!) <= gap)
    const named = began(0).length ? began(0) : began(1)
    if (!named.length) return { match: null, finalists: rankSeries(pool, volume.base).slice(0, OFFERED), needsPublishers: false }
    pool = named
  }

  if (owned.years.length) {
    // A year off by one is common (cover date against sale date).
    const inRun = pool.filter((s) => owned.years.every((y) => (s.year_began === null || y >= s.year_began - 1) && (s.year_ended === null || y <= s.year_ended + 1)))
    // The member's year rules every series out: offer them all, match none.
    if (!inRun.length) return { match: null, finalists: rankSeries(pool, volume.base).slice(0, OFFERED), needsPublishers: false }
    pool = inRun
    // Two volumes can both be running in a book's year (2018 to 2023, and 2023 on). The one that
    // began in a year on the member's books is the likelier, as is the one that fits most issues.
    prefer((s) => s.year_began !== null && owned.years.some((y) => Math.abs(y - s.year_began!) <= 1))
  }
  const fewest = Math.min(...pool.map(missing))
  prefer((s) => missing(s) === fewest)

  // A cover price of $3.99 or more was not printed on a regular comic before 2008,
  // so a series that ended before then is not the first place to look.
  const modern = (owned.topCoverCents ?? 0) >= MODERN_PRICE_CENTS
  if (modern) prefer((s) => s.year_ended === null || s.year_ended >= MODERN_PRICE_YEAR)

  let needsPublishers = false
  if (pool.length > 1 && owned.publisher) {
    // Only trust the publisher once every series in the running has a name to compare.
    if (pool.some((s) => s.publisher === null && s.publisher_id !== null)) needsPublishers = true
    else prefer((s) => samePublisher(s.publisher, owned.publisher))
  }

  const finalists = rankSeries(pool, volume.base).slice(0, OFFERED)
  // A lone candidate is still not a match when it is in another language, or when a modern cover
  // price says the book cannot belong to a series that ended years before: a new annual is not
  // an issue of the 1964 annuals just because that is the only series by the name.
  const tooOld = modern && pool.length === 1 && pool[0].year_ended !== null && pool[0].year_ended < MODERN_PRICE_YEAR
  const sure = pool.length === 1 && !tooOld && (pool[0].language === null || pool[0].language === 'en')
  return { match: sure ? pool[0] : null, finalists, needsPublishers }
}

const MODERN_PRICE_CENTS = 399
const MODERN_PRICE_YEAR = 2008

/** A series still coming out may be an issue or two ahead of the catalog. */
const CATALOG_LAG = 3

/**
 * Whether a catalog series has this issue. The catalog is kept by volunteers
 * and runs a little behind the shops, so a series still being published also
 * counts as having the next few issues after the last one listed.
 */
function listsIssue(s: CatalogSeries, issue: string) {
  if (s.issues.includes(issue)) return true
  const n = issueNumber(issue)
  if (n === null || s.year_ended !== null) return false
  const last = Math.max(0, ...s.issues.map((i) => issueNumber(i) ?? 0))
  return last > 0 && n > last && n <= last + CATALOG_LAG
}

/** Gathers a member's books into what `pickSeries` needs, per series. */
export function ownedBySeries(books: { title: string; issue: string; publisher: string | null; year: number | null; cover_price_cents?: number | null }[], issueKeyOf: (issue: string) => string) {
  const groups = new Map<string, Owned & { publishers: Map<string, number> }>()
  for (const book of books) {
    const key = titleKey(book.title)
    const group = groups.get(key) ?? { title: book.title, issues: [] as string[], publisher: null, years: [] as number[], publishers: new Map<string, number>() }
    const issue = issueKeyOf(book.issue)
    if (issue && !group.issues.includes(issue)) group.issues.push(issue)
    if (book.year && !group.years.includes(book.year)) group.years.push(book.year)
    if (book.cover_price_cents) group.topCoverCents = Math.max(group.topCoverCents ?? 0, book.cover_price_cents)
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
