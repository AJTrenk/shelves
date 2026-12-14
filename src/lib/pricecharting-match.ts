import { issueKey, titleKey } from '@/lib/series'

// Chooses which PriceCharting product is the member's book, and reads the
// prices off it. No network here, so it can be checked on its own.
//
// PriceCharting names a comic "Marvel Tales #138 (1982)" and files it under a
// "console" called "Comic Books Marvel Tales". Variants carry a tag in square
// brackets. Its search also returns trading cards and games, which are left out.

export type PcProduct = { id: string; name: string; console: string }
export type PcWanted = { title: string; issue: string; year: number | null }
export type PcPick = { product: PcProduct; sure: boolean }

/** "Amazing Spider-Man #300 [Newsstand] (1988)" as its title, issue, year and tags. */
export function parseProductName(name: string) {
  const years = [...name.matchAll(/\((\d{4})\)/g)]
  const year = years.length ? Number(years[years.length - 1][1]) : null
  const tags = [...name.matchAll(/\[([^\]]*)\]|\((?!\d{4}\))([^)]*)\)/g)].map((m) => (m[1] ?? m[2] ?? '').trim()).filter(Boolean)
  const bare = name.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const m = bare.match(/^(.*?)\s*#\s*([\p{L}\p{N}./-]+)$/u)
  return { title: m ? m[1].trim() : bare, issue: m ? m[2] : null, year, tags }
}

const consoleTitle = (console: string) => console.replace(/^comic books?\b/i, '').replace(/\(\d{4}\)/g, ' ').trim()

/** Whole words of `inner` appear, in order, inside `outer`. */
const within = (inner: string, outer: string) => inner.length > 2 && ` ${outer} `.includes(` ${inner} `)

/**
 * The product that is this issue, if any. `sure` only when the title is the
 * same, the year is known on both sides and within a year, it is the regular
 * edition, and no other product fits equally well. Anything looser is shown
 * to the admin as a match to check.
 */
export function pickProduct(want: PcWanted, products: PcProduct[]): PcPick | null {
  const title = titleKey(want.title)
  const issue = issueKey(want.issue)
  let best: PcPick | null = null
  let bestScore = -1
  let tied = false
  const seen = new Set<string>()
  for (const product of products) {
    if (!product.id || seen.has(product.id) || !/comic/i.test(product.console)) continue
    seen.add(product.id)
    const p = parseProductName(product.name)
    if (p.issue === null || issueKey(p.issue) !== issue) continue
    const keys = [titleKey(p.title), titleKey(consoleTitle(product.console))].filter(Boolean)
    const exact = keys.includes(title)
    if (!exact && !keys.some((k) => within(k, title) || within(title, k))) continue
    const gap = want.year !== null && p.year !== null ? Math.abs(want.year - p.year) : null
    // Two years apart is another volume of the same name.
    if (gap !== null && gap > 1) continue
    const regular = p.tags.length === 0
    const score = (exact ? 20 : 0) + (gap === 0 ? 6 : gap === 1 ? 4 : 0) + (regular ? 3 : 0)
    if (score > bestScore) {
      best = { product, sure: exact && gap !== null && regular }
      bestScore = score
      tied = false
    } else if (score === bestScore) {
      tied = true
    }
  }
  return best ? { product: best.product, sure: best.sure && !tied } : null
}

/** PriceCharting's price fields as they apply to comics, lowest grade first. "raw" is an ungraded copy. */
export const PC_GRADES = [
  ['raw', 'loose-price'],
  ['2.0', 'condition-9-price'],
  ['3.0', 'condition-13-price'],
  ['4.0', 'cib-price'],
  ['5.0', 'condition-14-price'],
  ['6.0', 'new-price'],
  ['7.0', 'condition-15-price'],
  ['8.0', 'graded-price'],
  ['9.0', 'condition-16-price'],
  ['9.2', 'box-only-price'],
  ['9.4', 'condition-17-price'],
  ['9.6', 'condition-10-price'],
  ['9.8', 'manual-only-price'],
  ['10.0', 'bgs-10-price'],
] as const

export type PcPrices = Record<string, number>

/** The comic prices in a product, in cents by grade. A field that is missing or zero is left out. */
export function pricesOf(product: Record<string, unknown>): PcPrices {
  const prices: PcPrices = {}
  for (const [grade, field] of PC_GRADES) {
    const cents = Number(product[field])
    if (Number.isInteger(cents) && cents > 0 && cents < 2_000_000_000) prices[grade] = cents
  }
  return prices
}

// PriceCharting keeps one figure for 4.0 and 4.5, for 6.0 and 6.5, and for 8.0 and 8.5.
const SPANS: Record<string, string> = { '4.0': '4.0 to 4.5', '6.0': '6.0 to 6.5', '8.0': '8.0 to 8.5' }

/**
 * The figures worth showing beside one copy: the ungraded price, and for a
 * copy with a grade, the graded price at that grade or the nearest one below.
 */
export function figuresFor(prices: PcPrices, grade: number | null): { label: string; cents: number }[] {
  const out: { label: string; cents: number }[] = []
  if (prices.raw) out.push({ label: 'Ungraded', cents: prices.raw })
  if (grade !== null && grade >= 2) {
    const tier = PC_GRADES.map(([g]) => g).filter((g) => g !== 'raw' && Number(g) <= grade && prices[g]).pop()
    if (tier) out.push({ label: `Graded ${SPANS[tier] ?? tier}`, cents: prices[tier] })
  }
  return out
}
