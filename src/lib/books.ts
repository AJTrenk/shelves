// Shared book vocabulary: the grade scale, labels, money helpers and row types.

/** The standard 10-point comic scale, best first. */
export const SCALE = [
  10, 9.9, 9.8, 9.6, 9.4, 9.2, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3, 2.5, 2, 1.8, 1.5, 1, 0.5,
] as const

const LABELS: Record<string, string> = {
  '10': 'Gem Mint', '9.9': 'Mint', '9.8': 'NM/M', '9.6': 'NM+', '9.4': 'NM', '9.2': 'NM-', '9': 'VF/NM',
  '8.5': 'VF+', '8': 'VF', '7.5': 'VF-', '7': 'FN/VF', '6.5': 'FN+', '6': 'FN', '5.5': 'FN-', '5': 'VG/FN',
  '4.5': 'VG+', '4': 'VG', '3.5': 'VG-', '3': 'GD/VG', '2.5': 'GD+', '2': 'GD', '1.8': 'GD-', '1.5': 'FR/GD',
  '1': 'FR', '0.5': 'PR',
}

export type GradeSource = 'ai' | 'owner' | 'certified'

export const SOURCE_LABEL: Record<GradeSource, string> = {
  ai: 'AI estimate',
  owner: 'Owner grade',
  certified: 'Certified',
}

export type PlanId = 'free' | 'pro' | 'business'

/**
 * The three plans. `grades` and `reads` are AI grades and cover reads per
 * calendar month. Every plan keeps as many books as the member likes.
 */
export const PLANS: Record<PlanId, { name: string; monthlyCents: number; grades: number; reads: number; extras: string[] }> = {
  free: { name: 'Free', monthlyCents: 0, grades: 15, reads: 75, extras: [] },
  pro: { name: 'Pro', monthlyCents: 995, grades: 50, reads: 200, extras: ['More detailed data on your collection'] },
  business: { name: 'Business', monthlyCents: 2995, grades: 250, reads: 1000, extras: ['More detailed data on your collection', 'Bid on whole collections (coming later)'] },
}
export const PLAN_IDS = Object.keys(PLANS) as PlanId[]

/**
 * A phone number in international form: "+12015550123". Ten digits are taken
 * as a US or Canadian number. Null when it cannot be a phone number.
 */
export function tidyPhone(raw: string | null | undefined) {
  const text = (raw ?? '').trim()
  const digits = text.replace(/\D/g, '')
  const full = text.startsWith('+') ? digits : digits.length === 10 ? `1${digits}` : digits.length === 11 && digits.startsWith('1') ? digits : ''
  return /^[0-9]{8,15}$/.test(full) ? `+${full}` : null
}

export const gradeLabel = (grade: number) => LABELS[String(Number(grade))] ?? ''

/**
 * The five conditions a member picks from, worst first, as the buttons show
 * them. A book still keeps a number on the 10-point scale underneath: picking a
 * condition saves its `grade`, and any number from `from` up to the next
 * condition reads back as that condition. So books graded before conditions
 * came in, and grades imported from a file, show as one of the five too.
 */
export const CONDITIONS = [
  { id: 'poor', label: 'Poor', grade: 1, from: 0 },
  { id: 'ok', label: 'OK', grade: 3, from: 1.8 },
  { id: 'good', label: 'Good', grade: 6, from: 5 },
  { id: 'very-good', label: 'Very Good', grade: 8, from: 7.5 },
  { id: 'new', label: 'Brand New', grade: 9.4, from: 9.2 },
] as const
export type ConditionId = (typeof CONDITIONS)[number]['id']

/** The condition a grade on the scale reads as. */
export const conditionOf = (grade: number) => [...CONDITIONS].reverse().find((c) => Number(grade) >= c.from) ?? CONDITIONS[0]

/**
 * A book's condition in words: "Graded 9.8" for a copy in a grading company's
 * case, where the number is the company's; otherwise one of the five
 * conditions. `none` is what to say when nothing is set.
 */
export const conditionText = (grade: number | string | null | undefined, source: GradeSource | null | undefined, none = 'No condition set') =>
  grade === null || grade === undefined ? none : source === 'certified' ? `Graded ${formatGrade(Number(grade))}` : conditionOf(Number(grade)).label
export const formatGrade = (grade: number) => Number(grade).toFixed(1)
export const isOnScale = (grade: number) => (SCALE as readonly number[]).includes(grade)

/** Nearest step on the scale, or null if the input is not a number from 0.5 to 10. */
export function snapToScale(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  if (!(n >= 0.5 && n <= 10)) return null
  return SCALE.reduce((best, step) => (Math.abs(step - n) < Math.abs(best - n) ? step : best), SCALE[0] as number)
}

export type SignatureKind = 'certified' | 'uncertified'

/** What a book's signature and remark are, as the forms send them. */
export type Marks = { signature: SignatureKind | null; signed_by: string | null; remarked: boolean; remark_by: string | null }

/** Tidies what a form sent: a signer needs a signature, a remark artist needs a remark. */
export function tidyMarks(input: { signature?: unknown; signedBy?: unknown; remarked?: unknown; remarkBy?: unknown }): Marks {
  const text = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 120) : '') || null
  const signature = input.signature === 'certified' || input.signature === 'uncertified' ? input.signature : null
  const remarked = input.remarked === true || input.remarked === '1'
  return { signature, signed_by: signature ? text(input.signedBy) : null, remarked, remark_by: remarked ? text(input.remarkBy) : null }
}

/** "Signed by Jim Lee, certified" and "Remark by Art Adams": one entry for each that applies. */
export function markLabels(b: Partial<Marks>) {
  const out: string[] = []
  if (b.signature) out.push(`Signed${b.signed_by ? ` by ${b.signed_by}` : ''}, ${b.signature === 'certified' ? 'certified' : 'not certified'}`)
  if (b.remarked) out.push(`Remark${b.remark_by ? ` by ${b.remark_by}` : ''}`)
  return out
}

/** What is saved for a variant the member ticked but did not describe. */
export const PLAIN_VARIANT = 'Variant cover'

/** "Variant: Cover B", or just "Variant cover" when the member did not say which. */
export const variantLabel = (variant: string) => (variant === PLAIN_VARIANT ? variant : `Variant: ${variant}`)

/** The publishers offered by name. Any other is typed in. */
export const PUBLISHERS = ['Marvel', 'DC Comics', 'Dark Horse Comics', 'Image']

/** "Marvel Comics", "DC" and "dark horse" become the names in the list; anything else is kept as typed. */
export function tidyPublisher(raw: string | null | undefined) {
  const name = (raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
  const key = name.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/ comics?$/, '')
  return PUBLISHERS.find((p) => p.toLowerCase().replace(/ comics$/, '') === key) ?? name
}

/** 1250 as "$12.50". Always dollars and cents. */
export function money(cents: number) {
  const dollars = (cents || 0) / 100
  return (dollars < 0 ? '-$' : '$') + Math.abs(dollars).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 1250 as "12.50", for a price box. Blank when there is no price. */
export const priceInput = (cents: number | null | undefined) => (cents ? (cents / 100).toFixed(2) : '')

/** "$1,250" or "1250.50" typed by a member, as whole cents. Blank or invalid is 0. */
export function toCents(input: unknown): number {
  const n = Number(String(input ?? '').replace(/[$,\s]/g, ''))
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 100), 2_000_000_000) : 0
}

/**
 * What a book counts for in the collection's value. The Longbox recommended
 * price comes first. Where Longbox has not set one, it is the member's own
 * estimate, then what they paid, then the original cover price.
 */
export function bookValue(b: Costed & { value_cents: number; longbox_cents?: number | null }) {
  const longbox = b.longbox_cents ?? 0
  if (longbox > 0) return { cents: longbox, fromLongbox: true, fromPaid: false, fromCover: false }
  const paid = bookPaid(b)
  return b.value_cents > 0
    ? { cents: b.value_cents, fromLongbox: false, fromPaid: false, fromCover: false }
    : { cents: paid.cents, fromLongbox: false, fromPaid: paid.cents > 0, fromCover: paid.fromCover }
}

type Costed = { paid_cents: number; cover_price_cents?: number | null }

/**
 * What the member paid for a book. Where they did not say, it is taken to be
 * the original cover price, when that is known. The figure the member typed is
 * the only one that goes into Longbox price data.
 */
export function bookPaid(b: Costed) {
  if (b.paid_cents > 0) return { cents: b.paid_cents, fromCover: false }
  const cover = b.cover_price_cents ?? 0
  return { cents: cover, fromCover: cover > 0 }
}

export const bookName = (b: { title: string; issue: string }) => `${b.title} #${b.issue}`

export type Defect = { area: string; note: string; severity: 'minor' | 'moderate' | 'major' }

export type Book = {
  id: string
  owner_id: string
  title: string
  issue: string
  publisher: string | null
  /** Which variant cover this copy is. Null for the regular cover. */
  variant: string | null
  /** Null when the book is not signed. */
  signature: SignatureKind | null
  signed_by: string | null
  /** An artist drew a sketch on this copy. */
  remarked: boolean
  remark_by: string | null
  year: number | null
  note: string | null
  /** Null until the member grades the book. */
  grade: number | null
  grade_source: GradeSource | null
  grade_low: number | null
  grade_high: number | null
  defects: Defect[]
  ai_grade_id: string | null
  value_cents: number
  paid_cents: number
  for_sale: boolean
  ask_cents: number | null
  for_trade: boolean
  photo_front: string | null
  /** The catalog's scan of this issue's cover, shown while the book has no photo of its own. */
  stock_cover?: string | null
  photo_back: string | null
  photo_spine: string | null
  /** When the member bought it, if they said. */
  bought_on: string | null
  /** What the comic sold for new, as printed on its cover. */
  cover_price_cents: number | null
  created_at: string
  /** Which of the year, publisher, cover price and stock cover Longbox filled in, not the member. */
  catalog_filled?: string[] | null
  /** The box the member keeps this copy in. Seen only by them. */
  box?: string | null
  /** The character or team the member files it under. Empty means Longbox works it out from the title. */
  filed_under?: string | null
}

/** "2026-11-28" from a date field, or null when it is blank, malformed or in the future. */
export function toDate(input: unknown) {
  const text = String(input ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) return null
  return text >= '1930-01-01' && Date.parse(text) <= Date.now() + 86_400_000 ? text : null
}

/**
 * Combined price figures for one issue, shown only when 3 or more members
 * stand behind them. The lowest and highest arrive once 5 do.
 */
export type PriceSummary = {
  kind: 'paid' | 'asking' | 'sold'
  members: number
  low_cents: number | null
  mid_cents: number
  high_cents: number | null
  low_grade: number | null
  high_grade: number | null
}

/** A listed book as other members see it. */
export type Listing = Pick<
  Book,
  'id' | 'owner_id' | 'title' | 'issue' | 'publisher' | 'variant' | 'signature' | 'signed_by' | 'remarked' | 'remark_by' | 'year' | 'note' | 'grade' | 'grade_source' | 'ask_cents' | 'for_trade' | 'photo_front' | 'stock_cover'
> & { seller: string }

/** The result of one AI estimate, as the browser receives it. */
export type GradeResult = {
  id: string
  grade: number
  low: number
  high: number
  defects: Defect[]
  summary: string
  photoNotes: string
  identified: { title: string | null; issue: string | null; publisher: string | null; year: number | null; variant: string | null; coverPriceCents: number | null; turns?: number; legacy?: number | null; runYear?: number | null }
  left: number
}
