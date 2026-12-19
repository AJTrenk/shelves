import { splitVolume, titleKey } from '@/lib/series'

// Grouping and sorting a collection, so the page can be arranged the way the
// member's boxes are: by character, by series, by box, oldest first.

export const GROUPS = {
  none: 'No groups',
  character: 'By character',
  series: 'By series',
  publisher: 'By publisher',
  year: 'By year',
  box: 'By box',
} as const
export type GroupBy = keyof typeof GROUPS

export const SORTS = {
  new: 'Newest added',
  series: 'Series A to Z, then issue',
  old: 'Oldest first',
  value: 'Highest value',
  grade: 'Best condition',
  issue: 'Issue number, low to high',
  rating: 'My rating, best first',
} as const
export type SortBy = keyof typeof SORTS

export const isGroup = (v: unknown): v is GroupBy => typeof v === 'string' && v in GROUPS
export const isSort = (v: unknown): v is SortBy => typeof v === 'string' && v in SORTS

/** What arranging needs to know about a book. */
export type Arrangeable = {
  title: string
  issue: string
  publisher: string | null
  year: number | null
  grade: number | null
  /** The character or team the book is filed under. */
  character?: string
  /** The box it is kept in. */
  box?: string | null
  valueCents?: number
  askCents?: number | null
  /** The member's own score out of 10, when they have rated the comic. */
  rating?: number | null
}

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
/** A title as it is alphabetized: without "The", and without its run's year, which sorts after the name. */
const shelfTitle = (title: string) => titleKey(splitVolume(title).base)
const byIssue = (a: Arrangeable, b: Arrangeable) => natural(a.issue, b.issue)
const bySeries = (a: Arrangeable, b: Arrangeable) =>
  natural(shelfTitle(a.title), shelfTitle(b.title)) || (splitVolume(a.title).year ?? 0) - (splitVolume(b.title).year ?? 0) || byIssue(a, b)

/** Puts books in order. "new" leaves them as they came, which is newest first. */
export function sortBooks<T extends Arrangeable>(books: T[], sort: SortBy): T[] {
  const out = [...books]
  if (sort === 'value') out.sort((a, b) => (b.valueCents ?? b.askCents ?? 0) - (a.valueCents ?? a.askCents ?? 0))
  if (sort === 'grade') out.sort((a, b) => (b.grade ?? -1) - (a.grade ?? -1))
  if (sort === 'series') out.sort(bySeries)
  // Oldest first: by year, a book with no year after those with one; within a year, by series and issue.
  if (sort === 'old') out.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || bySeries(a, b))
  // Issue number first, lowest to highest, whatever the series; the title settles ties.
  if (sort === 'issue') out.sort((a, b) => byIssue(a, b) || natural(a.title, b.title))
  // The member's favourites first; comics they have not rated come after, in series order.
  if (sort === 'rating') out.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || bySeries(a, b))
  return out
}

export type Group<T> = { key: string; label: string; books: T[] }

/** The group a book falls in, as a key to gather by, the heading to show, and whether it is the "none set" group. */
function groupOf(book: Arrangeable, by: GroupBy): { key: string; label: string; unset: boolean } {
  if (by === 'character') {
    const label = book.character || 'Other'
    return { key: label.toLowerCase(), label, unset: false }
  }
  if (by === 'series') return { key: titleKey(book.title), label: book.title, unset: false }
  if (by === 'publisher') return book.publisher ? { key: book.publisher.toLowerCase(), label: book.publisher, unset: false } : { key: '', label: 'No publisher set', unset: true }
  if (by === 'year') return book.year ? { key: String(book.year), label: String(book.year), unset: false } : { key: '', label: 'No year set', unset: true }
  if (by === 'box') return book.box ? { key: book.box.toLowerCase(), label: book.box, unset: false } : { key: '', label: 'Not in a box yet', unset: true }
  return { key: '', label: '', unset: false }
}

/**
 * Sorts the books, then gathers them into groups. Groups run in order of
 * their names ("Box 2" before "Box 10"; years oldest first), with books that
 * have nothing set for the grouping in a last group. With no grouping there is
 * one group with no heading.
 */
export function arrange<T extends Arrangeable>(books: T[], by: GroupBy, sort: SortBy): Group<T>[] {
  const sorted = sortBooks(books, sort)
  if (by === 'none') return sorted.length ? [{ key: '', label: '', books: sorted }] : []
  const groups = new Map<string, Group<T> & { unset: boolean; spelt: Map<string, number> }>()
  for (const book of sorted) {
    const g = groupOf(book, by)
    const have = groups.get(g.key) ?? { key: g.key, label: g.label, books: [], unset: g.unset, spelt: new Map<string, number>() }
    have.books.push(book)
    have.spelt.set(g.label, (have.spelt.get(g.label) ?? 0) + 1)
    groups.set(g.key, have)
  }
  // "Box 2" and "box 2" are one group, headed by whichever spelling most of its books use.
  for (const g of groups.values()) g.label = [...g.spelt].sort((a, b) => b[1] - a[1])[0][0]
  return [...groups.values()]
    .sort((a, b) => Number(a.unset) - Number(b.unset) || natural(by === 'series' ? shelfTitle(a.label) : a.label, by === 'series' ? shelfTitle(b.label) : b.label) || natural(a.label, b.label))
    .map(({ key, label, books }) => ({ key, label, books }))
}
