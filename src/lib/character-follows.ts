import { featuresCharacter } from '@/lib/characters'
import type { Release } from '@/lib/releases'

// Following a character: the member is told when a new series with that
// character is on the release calendar. A new series is an issue #1, which
// covers a new ongoing series, a mini-series, an annual and a one-shot.

/** How many characters one member can follow. */
export const FOLLOW_LIMIT = 40

/** A first issue on the calendar for a character the member follows. `id` names the series, to remember it was seen. */
export type NewSeries = { id: string; character: string; release: Release }

export const newSeriesId = (r: Pick<Release, 'k' | 'y'>) => `${r.k}#${r.y ?? ''}`

/** The first issues on the calendar that feature any of these characters, soonest first, each once. */
export function newSeriesFor(releases: Release[], characters: string[]): NewSeries[] {
  const out: NewSeries[] = []
  const seen = new Set<string>()
  for (const release of releases) {
    if (release.n !== '1') continue
    const id = newSeriesId(release)
    if (seen.has(id)) continue
    const character = characters.find((c) => featuresCharacter(release.s, c))
    if (!character) continue
    seen.add(id)
    out.push({ id, character, release })
  }
  return out
}
