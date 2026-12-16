import { issueNumber, splitVolume, titleKey, withVolume } from '@/lib/series'

// Decides which run of a title a newly added book belongs to. Pure logic, so
// it can be checked without a database.
//
// A member's books of one title can sit in several series: the plain title
// ("Iron Man") and titles that name a run ("Iron Man (2024)"). The evidence, best
// first: the legacy number on the cover, the year the series began (from the
// cover scan or the member), and the year on the book.

/** One of the member's series of this title, and what is known about its run. */
export type RunGroup = {
  /** The title its books carry, "Iron Man" or "Iron Man (2024)". */
  title: string
  /** The year in the title, for a series that names its run. */
  volumeYear: number | null
  /** From the catalog series it is matched to, when it is. */
  began: number | null
  ended: number | null
  issues: string[] | null
  /** Legacy number minus issue number, from the catalog or from the member's books. */
  offset: number | null
}

/** A catalog series of this name that Longbox already holds. */
export type RunCandidate = { year_began: number | null; year_ended: number | null; issues: string[]; legacy_offset: number | null }

export type NewCopy = { title: string; issue: string; year: number | null; legacy: number | null; runYear: number | null }

export type Placement = {
  title: string
  issue: string
  legacy: number | null
  runYear: number | null
  /** The member's series this book was kept apart from, when it went to another run. */
  apart: string | null
  /** What decided it. */
  why: 'legacy' | 'began' | 'year' | null
}

/** The value that appears most; null for an empty list or a tie at the top. */
export function mostCommon(values: number[]) {
  const counts = new Map<number, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  const ranked = [...counts].sort((a, b) => b[1] - a[1])
  return ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null
}

const only = <T,>(list: T[]) => (list.length === 1 ? list[0] : null)

export function chooseRun(copy: NewCopy, groups: RunGroup[], catalog: RunCandidate[] = []): Placement {
  const stay: Placement = { title: copy.title, issue: copy.issue, legacy: copy.legacy, runYear: copy.runYear, apart: null, why: null }
  const typed = splitVolume(copy.title)
  // The member named the run themselves: nothing to decide.
  if (typed.year !== null) return { ...stay, runYear: copy.runYear ?? typed.year }
  if (!groups.length) return stay

  const yearOf = (g: RunGroup) => g.began ?? g.volumeYear
  const into = (g: RunGroup, why: Placement['why'], issue = copy.issue, legacy = copy.legacy): Placement => ({
    title: g.volumeYear === null ? copy.title : withVolume(copy.title, g.volumeYear),
    issue,
    legacy,
    runYear: copy.runYear ?? yearOf(g),
    apart: null,
    why,
  })
  const n = issueNumber(copy.issue)

  // A cover that shows the legacy number large ("#1000") is read as issue 1000. When that is no
  // issue of a run the member has, and taking the run's gap off it gives one, it is the legacy number.
  if (n !== null && n > 200 && (copy.legacy === null || copy.legacy === n)) {
    const run = only(groups.filter((g) => g.offset !== null && g.issues !== null && !g.issues.includes(String(n)) && n - g.offset >= 1 && (g.issues.includes(String(n - g.offset)) || n - g.offset <= g.issues.length + 3)))
    if (run) return into(run, 'legacy', String(n - run.offset!), n)
  }

  const gap = copy.legacy !== null && n !== null && copy.legacy > n ? copy.legacy - n : null
  // 1. The legacy number fits one of the member's runs.
  if (gap !== null) {
    const run = groups.find((g) => g.offset === gap)
    if (run) return into(run, 'legacy')
  }
  // The year the series began, checked against the catalog when Longbox holds series of this name:
  // a year no series began in (give or take one) is a misread, and is dropped.
  let began = copy.runYear
  if (began !== null && catalog.length) {
    const near = catalog.filter((c) => c.year_began !== null && Math.abs(c.year_began - began!) <= 1 && (n === null || c.issues.includes(String(n))))
    const exact = near.filter((c) => c.year_began === began)
    began = exact.length ? began : (only(near)?.year_began ?? null)
  }
  // 2. The year the series began is one of the member's runs.
  if (began !== null) {
    const run = groups.find((g) => yearOf(g) === began)
    if (run) return into(run, 'began')
  }

  // 3. It disagrees with the member's plain series of this title: a run of its own.
  const plain = groups.find((g) => g.volumeYear === null)
  if (!plain) return stay
  const byLegacy = gap !== null && plain.offset !== null && gap !== plain.offset
  const byBegan = began !== null && yearOf(plain) !== null && Math.abs(began - yearOf(plain)!) >= 2
  const byYear = copy.year !== null && plain.began !== null && (copy.year < plain.began - 1 || (plain.ended !== null && copy.year > plain.ended + 1))
  if (!byLegacy && !byBegan && !byYear) return stay
  // Its run needs a year to be named by: the scan's, or the catalog series the legacy number or the year points to.
  const named =
    began ??
    (gap !== null ? only(catalog.filter((c) => c.legacy_offset === gap))?.year_began : null) ??
    (copy.year !== null
      ? only(catalog.filter((c) => c.year_began !== null && copy.year! >= c.year_began - 1 && (c.year_ended === null || copy.year! <= c.year_ended + 1) && (n === null || c.issues.includes(String(n)))))?.year_began
      : null) ??
    null
  if (named === null || named === yearOf(plain)) return stay
  return { title: withVolume(copy.title, named), issue: copy.issue, legacy: copy.legacy, runYear: named, apart: plain.title, why: byLegacy ? 'legacy' : byBegan ? 'began' : 'year' }
}

/** True when two titles are the same series name, whatever run they name. */
export const sameName = (a: string, b: string) => titleKey(splitVolume(a).base) === titleKey(splitVolume(b).base)
