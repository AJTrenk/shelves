import Link from 'next/link'
import { ReleaseCredit } from '@/components/release-weeks'
import { publicReleases } from '@/lib/public-releases'
import { mondayOf, weekName, weekRange } from '@/lib/release-dates'

/** How many issues the home page names before pointing to the full calendar. */
const SHOWN = 12

/**
 * On the home page, before sign-in: the new comics of the week, with the way
 * to the full calendar. First issues lead, since a new series is the news of
 * a week. Shows nothing at all when the calendar is off or empty.
 */
export async function ThisWeek() {
  const { releases, today } = await publicReleases()
  // This week, or the first week after it that has anything.
  const monday = releases.length ? mondayOf(releases[0].d) : null
  const week = releases.filter((r) => mondayOf(r.d) === monday)
  if (!monday || !week.length) return null
  const first = (n: string) => n === '1'
  const picks = [...week].sort((a, b) => Number(first(b.n)) - Number(first(a.n)) || a.k.localeCompare(b.k)).slice(0, SHOWN)
  // A busy week has more first issues than fit: then the list is all first issues and says so once, not on every line.
  const allFirst = picks.length > 1 && picks.every((r) => first(r.n))
  const name = weekName(monday, today)
  return (
    <section className="lp-sec" id="this-week">
      <div>
        <h2>New comics {name === 'This week' ? 'this week' : name === 'Next week' ? 'next week' : `the ${name.toLowerCase()}`}</h2>
        <p className="muted">
          {week.length === 1 ? '1 new issue reaches' : `${week.length} new issues reach`} comic shops {weekRange(monday)}.
        </p>
      </div>
      <div className="panel stack">
        {allFirst ? <p className="lbl">First issues</p> : null}
        <ul className="rel-cols">
          {picks.map((r) => (
            <li key={`${r.k}#${r.y}#${r.n}`}>
              <b>{`${r.s} #${r.n}`}</b>
              {first(r.n) && !allFirst ? <span className="chip ok">First issue</span> : null}
            </li>
          ))}
        </ul>
        <div className="acts">
          <Link className="btn" href="/releases" id="see-releases">
            {week.length > picks.length ? `See all ${week.length} and the weeks ahead` : 'See the weeks ahead'}
          </Link>
          <Link className="btn ghost" href="/login?mode=signup">Sign up free to follow your series</Link>
        </div>
        <p className="muted small"><ReleaseCredit /></p>
      </div>
    </section>
  )
}
