// A member's personal ratings, made by ranking. The member says whether they
// liked a comic, thought it was fine, or did not like it, then picks between
// it and comics they have already rated until its place is clear. The score
// out of 10 comes from that place, so a member never has to choose a number.

export const TIERS = [
  { id: 1, label: 'I liked it!', short: 'Liked it', top: 10, bottom: 6.7 },
  { id: 2, label: 'It was fine', short: 'It was fine', top: 6.6, bottom: 3.4 },
  { id: 3, label: 'I did not like it', short: 'Did not like it', top: 3.3, bottom: 0 },
] as const
export type Tier = (typeof TIERS)[number]['id']
export const isTier = (v: unknown): v is Tier => v === 1 || v === 2 || v === 3

/** A rating as it is stored: the comic, its tier, and its order within the tier (lower is better). */
export type Rating = { id: string; title_key: string; issue_key: string; title: string; issue: string; tier: Tier; rank: number }

/** The tier's name, for a score shown on its own. */
export const tierLabel = (tier: Tier) => TIERS.find((t) => t.id === tier)!.short

/** A rating with what is worked out from the whole list: its score, and its place among everything rated. */
export type Ranked = Rating & { score: number; place: number }

export const ratingKey = (r: { title_key: string; issue_key: string }) => `${r.title_key}|${r.issue_key}`

/** One tier's ratings, best first. */
export const tierOf = <T extends Rating>(ratings: T[], tier: Tier): T[] => ratings.filter((r) => r.tier === tier).sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))

/**
 * Every rating best first, each with its score and place. Within a tier the
 * best comic gets the tier's top score and the rest step down evenly towards
 * the bottom of the tier's range, so scores shift as more comics are rated.
 */
export function rankAll<T extends Rating>(ratings: T[]): (T & { score: number; place: number })[] {
  const out: (T & { score: number; place: number })[] = []
  for (const tier of TIERS) {
    const rows = tierOf(ratings, tier.id)
    rows.forEach((r, i) => {
      const score = Math.round((tier.top - ((tier.top - tier.bottom) * i) / rows.length) * 10) / 10
      out.push({ ...r, score, place: out.length + 1 })
    })
  }
  return out
}

/** A score as it is shown: always one decimal, "10.0". */
export const scoreText = (score: number) => score.toFixed(1)

/**
 * The rank that puts a comic at `position` in a tier's best-first list
 * (0 is the top; the list's length is the bottom). Null when the comics either
 * side are too close for a number to fit between them: the tier then needs
 * renumbering first.
 */
export function rankAt(rows: { rank: number }[], position: number): number | null {
  if (!rows.length) return 0
  const at = Math.min(Math.max(Math.trunc(position), 0), rows.length)
  if (at === 0) return rows[0].rank - 1
  if (at === rows.length) return rows[rows.length - 1].rank + 1
  const above = rows[at - 1].rank
  const below = rows[at].rank
  const between = (above + below) / 2
  return between > above && between < below ? between : null
}

/**
 * Finding a comic's place by asking "which did you like more?". `low` and
 * `high` bound where it can go in the tier's best-first list; `next` is which
 * comic to compare with, or null when the place is settled at `low`.
 */
export type Search = { low: number; high: number }
export const startSearch = (count: number): Search => ({ low: 0, high: count })
export const nextToCompare = (s: Search) => (s.low < s.high ? Math.floor((s.low + s.high) / 2) : null)
/** The answer to a comparison with the comic at `index`: the new one is better, worse, or too close to call (it goes just below). */
export function answer(s: Search, index: number, verdict: 'better' | 'worse' | 'same'): Search {
  if (verdict === 'better') return { low: s.low, high: index }
  if (verdict === 'worse') return { low: index + 1, high: s.high }
  return { low: index + 1, high: index + 1 }
}

/**
 * One rating per comic. Two books that were rated apart can come to name the
 * same comic (a series renamed to match another); the better-placed rating is
 * the one that counts.
 */
export function oneEach<T extends Rating>(ratings: T[]): T[] {
  const seen = new Set<string>()
  return [...ratings]
    .sort((a, b) => a.tier - b.tier || a.rank - b.rank || a.id.localeCompare(b.id))
    .filter((r) => (seen.has(ratingKey(r)) ? false : (seen.add(ratingKey(r)), true)))
}
