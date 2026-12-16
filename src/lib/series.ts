// Groups a member's books into series and works out which issues are missing.
//
// A series' run comes from one of three places, best first:
//   1. the catalog, when the member has matched the series to a catalog series
//      (optionally narrowed to a first and last issue);
//   2. the first and last issue the member typed in;
//   3. failing both, everything between the lowest and highest issue they own.

/** Longest run a member can set, matching the database's limit. */
export const MAX_RUN = 2000

/** Plain form of a series title, so small differences in typing still match. */
export function titleKey(title: string) {
  const lower = title.trim().toLowerCase()
  const plain = lower.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '')
  return (plain || lower).slice(0, 120)
}

/**
 * A title can say which run of a series it is, by the year the run began:
 * "Iron Man (2024)" and "Iron Man" are two series of a member's, both called
 * Iron Man in the catalog. `base` is the name without the year.
 */
export function splitVolume(title: string): { base: string; year: number | null } {
  const text = title.trim()
  const m = /^(.*\S)\s*\((\d{4})\)$/.exec(text)
  const year = m ? Number(m[2]) : null
  return m && year !== null && year >= 1900 && year <= 2100 ? { base: m[1].trim(), year } : { base: text, year: null }
}

/** "Iron Man" as the run that began in 2024: "Iron Man (2024)". A year already on the title is replaced. */
export const withVolume = (title: string, year: number) => `${splitVolume(title).base.slice(0, 112)} (${year})`

/**
 * True when a book cannot be the catalog's issue of the series it is filed
 * under: its year is outside the series' years, or its year or cover price
 * disagrees with the catalog's entry for that issue. Such a book is usually
 * from another run of the same title. Blanks never disagree.
 */
export function fromAnotherRun(
  book: { year?: number | null; cover_price_cents?: number | null; variant?: string | null; catalog_filled?: string[] | null },
  entry: { year: number | null; cover_price_cents: number | null } | null | undefined,
  series?: { year_began: number | null; year_ended: number | null } | null,
) {
  // A year or price Longbox itself wrote from the catalog says nothing about the book.
  const wrote = book.catalog_filled ?? []
  const year = wrote.includes('year') ? null : (book.year ?? null)
  // A year off by one is common (cover date against sale date).
  if (year !== null && series && ((series.year_began !== null && year < series.year_began - 1) || (series.year_ended !== null && year > series.year_ended + 1))) return true
  if (!entry) return false
  if (year !== null && entry.year !== null && Math.abs(year - entry.year) > 1) return true
  // A variant cover often carries its own price, so its price says nothing about the run.
  return !book.variant && !wrote.includes('cover') && book.cover_price_cents != null && entry.cover_price_cents !== null && book.cover_price_cents !== entry.cover_price_cents
}

/** The id of a series' block on the series page, so links can jump to it. */
export const seriesAnchor = (key: string) => 's-' + key.replace(/[^\p{L}\p{N}]+/gu, '-')

/**
 * Plain form of an issue, so a member's "#007" matches the catalog's "7" and a
 * variant such as "1 [Second Printing]" or "1 - The Zoo" counts as issue 1.
 * Empty when there is no number at all ("[nn]").
 */
export function issueKey(issue: string) {
  let text = issue.trim().replace(/^#/, '')
  while (/\[[^\]]*\]\s*$/.test(text)) text = text.replace(/\s*\[[^\]]*\]\s*$/, '')
  text = text.split(' - ')[0].trim().toLowerCase()
  // "1 (681)": a relaunched series' issue with its legacy number after it. The issue is 1.
  text = text.replace(/^(\d+)\s*\((?:lgy\s*#?\s*)?\d+\)$/, '$1')
  return (/^\d+$/.test(text) ? String(Number(text)) : text).slice(0, 12)
}

/** "300" as a number; null for issues that are not plain numbers ("Annual 1", "1A"). */
export function issueNumber(issue: string) {
  const text = issue.trim().replace(/^#/, '')
  return /^\d{1,5}$/.test(text) ? Number(text) : null
}

export type SeriesBook = { id: string; title: string; issue: string; publisher: string | null; year?: number | null; cover_price_cents?: number | null; catalog_checked_at?: string | null; photo_front?: string | null; stock_cover?: string | null; variant?: string | null; catalog_filled?: string[] | null; legacy_number?: number | null }

/** The catalog series a member's series is matched to. */
export type CatalogMatch = {
  id: number
  name: string
  publisher: string | null
  year_began: number | null
  year_ended: number | null
  issues: string[]
  fetched_at: string
}

export type Run = {
  title_key: string
  title: string
  first_issue: number | null
  last_issue: number | null
  /** True when Longbox made the catalog match itself. */
  auto_matched?: boolean
  catalog: CatalogMatch | null
}

export type Series = {
  key: string
  /**
   * Other titles the member filed books of this series under, folded in because they are matched to
   * the same catalog series: "Moon Knight" for books of "Moon Knight: Fist of Khonshu".
   */
  alsoFiledAs: { key: string; title: string }[]
  title: string
  publisher: string | null
  /** The member's copies, in issue order. */
  books: SeriesBook[]
  /** True when the run comes from the catalog or from the member; false when it is inferred. */
  hasGoal: boolean
  catalog: CatalogMatch | null
  /** True when Longbox matched the series to the catalog by itself. */
  auto: boolean
  /** The first and last issue of the run. Null for a whole catalog series, or when there is nothing to go on. */
  first: number | null
  last: number | null
  /** Issues in the run the member has at least one copy of. */
  have: number
  /** Issues in the run. Zero when there are no numbered issues to go on. */
  total: number
  /** The issues still needed, as written on a cover: "6", "8", "annual 1". */
  missing: string[]
  /** False when the member has said they are not collecting this series: nothing counts as missing. */
  collecting: boolean
}

const byIssue = (a: SeriesBook, b: SeriesBook) =>
  (issueNumber(a.issue) ?? Infinity) - (issueNumber(b.issue) ?? Infinity) ||
  a.issue.localeCompare(b.issue, undefined, { numeric: true })

export function buildSeries(books: SeriesBook[], runs: Run[], skipped: Set<string> = new Set()): Series[] {
  const groups = new Map<string, SeriesBook[]>()
  for (const book of books) {
    const key = titleKey(book.title)
    groups.set(key, [...(groups.get(key) ?? []), book])
  }
  const goals = new Map(runs.map((run) => [run.title_key, run]))

  // The same series is often filed under two titles: a cover scan reads "Moon Knight" off one book
  // and "Moon Knight: Fist of Khonshu" off the next. Once both titles are matched to the same
  // catalog series they are one series. It goes under the title the catalog uses if the member has
  // it, otherwise under the title with the most books.
  const sameSeries = new Map<number, string[]>()
  for (const run of runs) if (run.catalog) sameSeries.set(run.catalog.id, [...(sameSeries.get(run.catalog.id) ?? []), run.title_key])
  const folded = new Map<string, { key: string; title: string }[]>()
  for (const [, titles] of sameSeries) {
    if (titles.length < 2) continue
    const named = titleKey(goals.get(titles[0])!.catalog!.name)
    const lead = titles.includes(named) ? named : [...titles].sort((a, b) => (groups.get(b)?.length ?? 0) - (groups.get(a)?.length ?? 0) || a.localeCompare(b))[0]
    for (const other of titles.filter((t) => t !== lead)) {
      folded.set(lead, [...(folded.get(lead) ?? []), { key: other, title: groups.get(other)?.[0]?.title ?? goals.get(other)!.title }])
      groups.set(lead, [...(groups.get(lead) ?? []), ...(groups.get(other) ?? [])])
      groups.delete(other)
      goals.delete(other)
    }
  }

  const keys = new Set([...groups.keys(), ...goals.keys()])
  const all = [...keys].map((key): Series => {
    const owned = (groups.get(key) ?? []).sort(byIssue)
    const goal = goals.get(key)
    const ownedKeys = new Set(owned.map((b) => issueKey(b.issue)))
    const numbers = [...ownedKeys].map(issueNumber).filter((n): n is number => n !== null)

    let first = goal?.first_issue ?? null
    let last = goal?.last_issue ?? null
    let run: string[] = []
    if (goal?.catalog) {
      // Every issue the catalog lists, or only those inside the member's first and last issue.
      const [from, to] = [first, last]
      run = goal.catalog.issues.filter((issue) => {
        const n = issueNumber(issue)
        return from === null || to === null || (n !== null && n >= from && n <= to)
      })
    } else {
      if (first === null && numbers.length) {
        first = Math.min(...numbers)
        last = Math.max(...numbers)
      }
      if (first !== null && last !== null) {
        for (let n = first; n <= Math.min(last, first + MAX_RUN - 1); n++) run.push(String(n))
        last = Math.min(last, first + MAX_RUN - 1)
      }
    }
    const collecting = !skipped.has(key)
    // A series the member is not collecting has no run to fill: only what they own.
    if (!collecting) run = []
    const missing = run.filter((issue) => !ownedKeys.has(issue))

    const alsoFiledAs = folded.get(key) ?? []
    return {
      key,
      alsoFiledAs,
      // A series made of several titles goes by the one it is filed under, not by whichever book sorts first.
      title: (alsoFiledAs.length ? goal?.title : undefined) ?? owned.find((b) => titleKey(b.title) === key)?.title ?? owned[0]?.title ?? goal?.title ?? key,
      publisher: owned.find((b) => b.publisher)?.publisher ?? goal?.catalog?.publisher ?? null,
      books: owned,
      hasGoal: Boolean(goal),
      catalog: goal?.catalog ?? null,
      auto: Boolean(goal?.catalog && goal.auto_matched),
      first,
      last,
      have: run.length - missing.length,
      total: run.length,
      missing,
      collecting,
    }
  })
  return all.sort((a, b) => a.title.localeCompare(b.title))
}

/** ["6", "8", "9", "12", "annual 1"] as "#6, #8–9, #12, #annual 1". */
export function formatRanges(issues: string[]) {
  const parts: string[] = []
  for (let i = 0; i < issues.length; i++) {
    const start = issueNumber(issues[i])
    let j = i
    while (start !== null && j + 1 < issues.length && issueNumber(issues[j + 1]) === start + (j + 1 - i)) j++
    parts.push(j > i ? `#${issues[i]}–${issues[j]}` : `#${issues[i]}`)
    i = j
  }
  return parts.join(', ')
}

/** The most books a run can add in one go. */
export const RUN_LIMIT = 150

/**
 * Reads a list of issues typed in one box: "1-11", "1 to 5, 7, 9-12", "Annual 1".
 * A range needs two whole numbers. `error` is a message to show, or null.
 */
export function parseIssueList(text: string): { issues: string[]; error: string | null } {
  const seen = new Set<string>()
  const issues: string[] = []
  const add = (issue: string) => {
    const key = issueKey(issue)
    if (key && !seen.has(key)) {
      seen.add(key)
      issues.push(issue)
    }
  }
  for (const part of text.split(/[,;\n]+/)) {
    const token = part.trim().replace(/^#/, '')
    if (!token) continue
    const range = /^(\d{1,5})\s*(?:-|\u2013|\u2014|to|through)\s*#?(\d{1,5})$/i.exec(token)
    if (range) {
      const [from, to] = [Number(range[1]), Number(range[2])]
      if (to < from) return { issues: [], error: `"${token}" runs backwards. Put the lower issue first.` }
      if (to - from >= RUN_LIMIT) return { issues: [], error: `That is more than ${RUN_LIMIT} issues. Add the run in smaller parts.` }
      for (let n = from; n <= to; n++) add(String(n))
    } else if (token.length <= 12) {
      add(/^\d+$/.test(token) ? String(Number(token)) : token)
    } else {
      return { issues: [], error: `"${token.slice(0, 30)}" is not an issue number. Use numbers, ranges like 1-11, and commas between them.` }
    }
    if (issues.length > RUN_LIMIT) return { issues: [], error: `That is more than ${RUN_LIMIT} issues. Add the run in smaller parts.` }
  }
  if (!issues.length) return { issues: [], error: 'Say which issues you have, such as 1-11 or 3, 5, 8.' }
  return { issues, error: null }
}
