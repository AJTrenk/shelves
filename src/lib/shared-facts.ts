// Facts about a comic that are the same for every copy of it: the year it came
// out, its publisher and its original cover price. When one member's copy has
// them and another's does not, the blanks are filled in to match; when an
// admin corrects one, the other copies follow.
//
// What is never shared: anything about the copy or its owner (condition,
// photos, signatures, what was paid, value, notes, where it is kept), and the
// title and issue themselves, which are what make two books the same comic.

export type Facts = { year: number | null; publisher: string | null; cover_price_cents: number | null }

/** One member's copy of a comic, as far as matching needs to know it. */
export type Copy = Facts & {
  id: string
  /** A variant cover often carries its own price, so its cover price is left out of matching. */
  variant: string | null
  /** The facts on this copy that Longbox wrote, not the member: 'year', 'publisher', 'cover'. */
  catalog_filled: string[] | null
}

export type Change = { id: string; patch: Partial<Facts> & { catalog_filled: string[] } }

const TAG = { year: 'year', publisher: 'publisher', cover_price_cents: 'cover' } as const
type Field = keyof typeof TAG
const FIELDS = Object.keys(TAG) as Field[]

/** True when the copy's value for a fact was written by Longbox and not typed by its owner. */
const wrote = (copy: Copy, field: Field) => (copy.catalog_filled ?? []).includes(TAG[field])

/** The most common value; a tie goes to `tie` when given, and to nobody otherwise. */
function mostCommon<T extends string | number>(values: T[], tie?: (a: T, b: T) => number): T | null {
  const counts = new Map<T, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || (tie ? tie(a[0], b[0]) : 0))
  if (!ranked.length) return null
  if (!tie && ranked.length > 1 && ranked[1][1] === ranked[0][1]) return null
  return ranked[0][0]
}

/** The same publisher however it is capitalized, shown the way most copies spell it. */
function commonPublisher(names: string[]) {
  const key = mostCommon(names.map((n) => n.toLowerCase()))
  return key === null ? null : mostCommon(names.filter((n) => n.toLowerCase() === key), (a, b) => a.localeCompare(b))
}

/**
 * What the copies of one comic agree on. A fact members typed themselves
 * counts before one Longbox filled in. Nothing is agreed when the copies'
 * years are more than a year apart: those are different runs of one title
 * filed under the same name, and matching them would spread the wrong run's
 * details.
 */
export function agreedFacts(copies: Copy[]): Facts {
  const none: Facts = { year: null, publisher: null, cover_price_cents: null }
  const years = copies.flatMap((c) => (c.year === null ? [] : [c.year]))
  if (years.length && Math.max(...years) - Math.min(...years) > 1) return none

  const values = <T extends string | number>(field: Field, from: Copy[]) => {
    const own = from.filter((c) => c[field] !== null && !wrote(c, field)).map((c) => c[field] as T)
    return own.length ? own : from.filter((c) => c[field] !== null).map((c) => c[field] as T)
  }
  // Cover date and sale date can fall a year apart; the more common wins, and the earlier on a tie.
  const year = mostCommon(values<number>('year', copies), (a, b) => a - b)
  const publisher = commonPublisher(values<string>('publisher', copies))
  // The regular cover's price: only when every copy that has one says the same.
  const prices = [...new Set(values<number>('cover_price_cents', copies.filter((c) => !c.variant)))]
  return { year, publisher, cover_price_cents: prices.length === 1 ? prices[0] : null }
}

const tagged = (copy: Copy, fields: Field[]) => [...new Set([...(copy.catalog_filled ?? []), ...fields.map((f) => TAG[f])])]

/**
 * Fills each copy's blanks with what the copies agree on. Nothing a copy
 * already says is changed. What is filled in is marked as Longbox's, so it
 * is never mistaken for something the member said about their book.
 */
export function fillBlanks(copies: Copy[]): Change[] {
  if (copies.length < 2) return []
  const facts = agreedFacts(copies)
  const changes: Change[] = []
  for (const copy of copies) {
    const fields = FIELDS.filter((f) => copy[f] === null && facts[f] !== null && !(f === 'cover_price_cents' && copy.variant))
    if (!fields.length) continue
    const patch: Partial<Facts> = {}
    for (const f of fields) Object.assign(patch, { [f]: facts[f] })
    changes.push({ id: copy.id, patch: { ...patch, catalog_filled: tagged(copy, fields) } })
  }
  return changes
}

/**
 * An admin corrected one copy of a comic: `before` is what it said, `after`
 * what it says now, `others` the other copies of the same comic. Returns the
 * changes that bring the others into line.
 *
 * A fact follows the correction when the other copy had it blank, had it from
 * Longbox, or held the same value the admin just replaced; a year also when it
 * is within a year of the new one, and a publisher always. A copy whose own
 * year is far from the corrected comic's is another run and is left alone, as
 * is a cover price its owner typed that was different to begin with.
 */
export function spreadCorrection(others: Copy[], before: Facts & { variant: string | null }, after: Facts & { variant: string | null }): Change[] {
  const comicYear = after.year ?? before.year
  const changes: Change[] = []
  for (const copy of others) {
    const ownYear = wrote(copy, 'year') ? null : copy.year
    if (ownYear !== null && comicYear !== null && Math.abs(ownYear - comicYear) > 1 && ownYear !== before.year) continue
    const fields: Field[] = []
    if (after.year !== null && after.year !== before.year && copy.year !== after.year) fields.push('year')
    if (after.publisher !== null && after.publisher !== before.publisher && copy.publisher !== after.publisher) fields.push('publisher')
    if (
      after.cover_price_cents !== null && after.cover_price_cents !== before.cover_price_cents && copy.cover_price_cents !== after.cover_price_cents &&
      !after.variant && !copy.variant &&
      (copy.cover_price_cents === null || wrote(copy, 'cover_price_cents') || copy.cover_price_cents === before.cover_price_cents)
    ) fields.push('cover_price_cents')
    if (!fields.length) continue
    const patch: Partial<Facts> = {}
    for (const f of fields) Object.assign(patch, { [f]: after[f] })
    changes.push({ id: copy.id, patch: { ...patch, catalog_filled: tagged(copy, fields) } })
  }
  return changes
}

/** A book's facts as they were before an edit, with the note of which ones Longbox filled in. */
export type Filled = Facts & { variant: string | null; catalog_filled: string[] | null }

/**
 * The note of which facts Longbox filled in, after someone has edited the
 * book: a fact they changed is theirs now, so its mark comes off.
 */
export function stillFilled(before: Filled, after: Facts): string[] {
  const changed = FIELDS.filter((f) => before[f] !== after[f]).map((f) => TAG[f] as string)
  return (before.catalog_filled ?? []).filter((tag) => !changed.includes(tag))
}

/** In words, the facts on a book that Longbox filled in: "year and cover price". Empty when there are none. */
export function filledInWords(catalogFilled: string[] | null) {
  const names = [['year', 'year'], ['publisher', 'publisher'], ['cover', 'cover price']].filter(([tag]) => (catalogFilled ?? []).includes(tag)).map(([, name]) => name)
  return names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(' and ')
}
