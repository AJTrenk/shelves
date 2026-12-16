import { snapToScale, type Defect, type GradeResult } from '@/lib/books'

/** Photos can hide defects, so an estimate from loose-book photos never goes above this. */
export const PHOTO_CEILING = 9.6

export const AREAS = ['spine', 'corners', 'cover', 'edges', 'staples', 'back', 'other']
export const SEVERITIES = ['minor', 'moderate', 'major'] as const

export type GradeOutcome =
  | { ok: true; result: Omit<GradeResult, 'id' | 'left'>; model: string }
  | { ok: false; reason: 'not_comic' | 'unreadable' }

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const textOrNull = (v: unknown, max: number) => text(v, max) || null

/** What Claude read from the cover, cleaned up. Anything missing or malformed becomes null. */
export function identifiedFrom(d: Record<string, unknown>): GradeResult['identified'] {
  const year = Number(d.year)
  const price = Number(d.coverPriceCents)
  const turns = Number(d.quarterTurns)
  const legacy = Number(d.legacyNumber)
  const began = Number(d.seriesYear)
  return {
    title: textOrNull(d.title, 120),
    issue: textOrNull(d.issue, 12)?.replace(/^#/, '') ?? null,
    publisher: textOrNull(d.publisher, 60),
    year: Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null,
    variant: textOrNull(d.variant, 60),
    // A printed cover price is a few cents to a few dollars; anything else is a misread.
    coverPriceCents: Number.isInteger(price) && price >= 1 && price <= 100_000 ? price : null,
    // Quarter turns clockwise the front photo needs to stand upright; 0 when it is fine or was not said.
    turns: turns === 1 || turns === 2 || turns === 3 ? turns : 0,
    legacy: Number.isInteger(legacy) && legacy >= 1 && legacy <= 99_999 ? legacy : null,
    // The year the volume began, not the issue's year. No comic series began before 1930 or in the future.
    runYear: Number.isInteger(began) && began >= 1930 && began <= new Date().getFullYear() + 1 ? began : null,
  }
}

/**
 * Turns Claude's raw answer into an estimate the site can store. The model's
 * numbers are never trusted as-is: grades are snapped to the scale, the photo
 * ceiling is applied, and the range is forced to contain the grade.
 */
export function checkEstimate(d: Record<string, unknown> | null, model: string): GradeOutcome {
  if (!d) return { ok: false, reason: 'unreadable' }
  if (d.isComic === false) return { ok: false, reason: 'not_comic' }

  const slab = snapToScale(d.slabGrade)
  let grade = slab ?? snapToScale(d.grade)
  if (grade === null) return { ok: false, reason: 'unreadable' }
  if (slab === null) grade = Math.min(grade, PHOTO_CEILING)
  const low = Math.min(snapToScale(d.low) ?? grade, grade)
  const high = slab ?? Math.min(Math.max(snapToScale(d.high) ?? grade, grade), PHOTO_CEILING)

  const defects: Defect[] = (Array.isArray(d.defects) ? d.defects : [])
    .slice(0, 8)
    .map((x: Record<string, unknown> | null) => ({
      area: AREAS.includes(String(x?.area)) ? String(x?.area) : 'other',
      note: text(x?.note, 160),
      severity: SEVERITIES.find((s) => s === x?.severity) ?? 'minor',
    }))
    .filter((x) => x.note)

  return {
    ok: true,
    model,
    result: {
      grade,
      low,
      high,
      defects,
      summary: text(d.summary, 240),
      photoNotes: text(d.photoNotes, 240),
      identified: identifiedFrom(d),
    },
  }
}
