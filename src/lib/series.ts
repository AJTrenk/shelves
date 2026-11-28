// Groups a member's books into series and works out which issues are missing.
//
// There is no comic catalog connected yet, so "missing" means a gap in a run:
// either the run the member says they are collecting, or, when they have not
// said, everything between the lowest and highest issue number they own.

/** Longest run a member can set, matching the database's limit. */
export const MAX_RUN = 2000

/** Plain form of a series title, so small differences in typing still match. */
export function titleKey(title: string) {
  const lower = title.trim().toLowerCase()
  const plain = lower.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '')
  return (plain || lower).slice(0, 120)
}

/** The id of a series' block on the series page, so links can jump to it. */
export const seriesAnchor = (key: string) => 's-' + key.replace(/[^\p{L}\p{N}]+/gu, '-')

/** "300" as a number; null for issues that are not plain numbers ("Annual 1", "1A"). */
export function issueNumber(issue: string) {
  const text = issue.trim().replace(/^#/, '')
  return /^\d{1,5}$/.test(text) ? Number(text) : null
}

export type SeriesBook = { id: string; title: string; issue: string; publisher: string | null }
export type Run = { title_key: string; title: string; first_issue: number; last_issue: number }

export type Series = {
  key: string
  title: string
  publisher: string | null
  /** The member's copies, in issue order. */
  books: SeriesBook[]
  /** True when the member set the run; false when it is inferred from what they own. */
  hasGoal: boolean
  first: number | null
  last: number | null
  /** Issues in the run the member has at least one copy of. */
  have: number
  /** Issues in the run. Zero when the series has no numbered issues to go on. */
  total: number
  missing: number[]
}

const byIssue = (a: SeriesBook, b: SeriesBook) =>
  (issueNumber(a.issue) ?? Infinity) - (issueNumber(b.issue) ?? Infinity) ||
  a.issue.localeCompare(b.issue, undefined, { numeric: true })

export function buildSeries(books: SeriesBook[], runs: Run[]): Series[] {
  const groups = new Map<string, SeriesBook[]>()
  for (const book of books) {
    const key = titleKey(book.title)
    groups.set(key, [...(groups.get(key) ?? []), book])
  }
  const goals = new Map(runs.map((run) => [run.title_key, run]))

  const keys = new Set([...groups.keys(), ...goals.keys()])
  const all = [...keys].map((key): Series => {
    const owned = (groups.get(key) ?? []).sort(byIssue)
    const goal = goals.get(key)
    const numbers = new Set(owned.map((b) => issueNumber(b.issue)).filter((n): n is number => n !== null))

    let first: number | null = null
    let last: number | null = null
    if (goal) {
      first = goal.first_issue
      last = goal.last_issue
    } else if (numbers.size) {
      first = Math.min(...numbers)
      last = Math.min(Math.max(...numbers), first + MAX_RUN - 1)
    }

    const missing: number[] = []
    if (first !== null && last !== null) {
      for (let n = first; n <= last; n++) if (!numbers.has(n)) missing.push(n)
    }
    const total = first !== null && last !== null ? last - first + 1 : 0
    return {
      key,
      title: owned[0]?.title ?? goal?.title ?? key,
      publisher: owned.find((b) => b.publisher)?.publisher ?? null,
      books: owned,
      hasGoal: Boolean(goal),
      first,
      last,
      have: total - missing.length,
      total,
      missing,
    }
  })
  return all.sort((a, b) => a.title.localeCompare(b.title))
}

/** [6, 8, 9, 12] as "#6, #8–9, #12". */
export function formatRanges(numbers: number[]) {
  const parts: string[] = []
  for (let i = 0; i < numbers.length; i++) {
    let j = i
    while (numbers[j + 1] === numbers[j] + 1) j++
    parts.push(j > i ? `#${numbers[i]}–${numbers[j]}` : `#${numbers[i]}`)
    i = j
  }
  return parts.join(', ')
}
