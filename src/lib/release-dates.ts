// Dates on the release calendar. A date is a day like "2026-12-09"; weeks start on Monday.

const noon = (d: string) => new Date(`${d}T12:00:00Z`)

/** Part of a date in words: `part('2026-12-09', { weekday: 'short' })` is "Wed". */
export const part = (d: string, options: Intl.DateTimeFormatOptions) => noon(d).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })

/** "Wednesday, Dec 9". */
export const releaseDay = (d: string) => part(d, { weekday: 'long', month: 'short', day: 'numeric' })

/** The Monday of the week a day falls in. */
export const mondayOf = (d: string) => {
  const day = noon(d)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return day.toISOString().slice(0, 10)
}

/** "Dec 14 to 20", or "Dec 28 to Jan 3" across a month end. */
export const weekRange = (monday: string) => {
  const sunday = noon(monday)
  sunday.setUTCDate(sunday.getUTCDate() + 6)
  const end = sunday.toISOString().slice(0, 10)
  return `${part(monday, { month: 'short', day: 'numeric' })} to ${part(end, monday.slice(5, 7) === end.slice(5, 7) ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`
}

/** "This week", "Next week" or "Week of Jan 4", for a week's Monday seen from today. */
export const weekName = (monday: string, today: string) => {
  const gap = Math.round((noon(monday).getTime() - noon(mondayOf(today)).getTime()) / (7 * 86_400_000))
  return gap <= 0 ? 'This week' : gap === 1 ? 'Next week' : `Week of ${part(monday, { month: 'short', day: 'numeric' })}`
}

/** Releases a week at a time, and within a week by the day they reach shops. Expects them soonest first. */
export function byWeek<T extends { d: string }>(releases: T[]) {
  const weeks = new Map<string, Map<string, T[]>>()
  for (const r of releases) {
    const monday = mondayOf(r.d)
    if (!weeks.has(monday)) weeks.set(monday, new Map())
    const days = weeks.get(monday)!
    days.set(r.d, [...(days.get(r.d) ?? []), r])
  }
  return weeks
}
