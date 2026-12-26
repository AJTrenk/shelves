import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { SiteFooter } from '@/components/legal'
import { PublicHeader } from '@/components/public-header'
import { ReleaseCredit, ReleaseWeeks } from '@/components/release-weeks'
import { publicReleases } from '@/lib/public-releases'
import { metronLink } from '@/lib/releases'

// The release calendar as anyone can see it, with no login: every new comic
// due this week and in the four after it. Members get the same list on their
// dashboard, with their own series picked out and buttons to add an issue
// (proxy.ts sends them there).

export const metadata: Metadata = {
  title: 'New comic book releases this week',
  description: 'Every new comic reaching shops this week and in the weeks ahead, by release day. Sign up free and Longbox picks out the series you collect.',
  alternates: { canonical: '/releases' },
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const SIGNUP = '/login?mode=signup'

export default function PublicReleases(props: Props) {
  return (
    <>
      <PublicHeader />
      <main className="wrap">
        <section className="stack">
          <h1>New comics</h1>
          <p className="muted" style={{ maxWidth: '62ch' }}>
            Every new issue reaching comic shops this week and in the four weeks after, by the day it comes out.{' '}
            <Link href={SIGNUP}>Sign up free</Link> and Longbox picks out the series you collect, so you never miss an issue.
          </p>
        </section>
        <Suspense fallback={<p className="muted">Loading the calendar</p>}>
          <Calendar {...props} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  )
}

async function Calendar({ searchParams }: Props) {
  const query = await searchParams
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 80) : ''
  const { on, ready, releases, today } = await publicReleases()
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = words.length ? releases.filter((r) => words.every((w) => `${r.s} #${r.n}`.toLowerCase().includes(w))) : releases

  if (!on || !releases.length) {
    return (
      <p className="empty" id="public-releases">
        {on && !ready ? 'The calendar is being filled in. Check back in a minute.' : 'The release calendar has nothing on it right now. Check back soon.'}
      </p>
    )
  }
  return (
    <section className="stack" id="public-releases">
      <form className="toolbar" action="/releases" role="search">
        <input id="pr-q" type="search" name="q" aria-label="Search the calendar" defaultValue={q} placeholder="Search for a series" style={{ maxWidth: 360 }} />
        <button className="btn ghost small" type="submit">Search</button>
        {q ? <Link className="btn ghost small" href="/releases">Show all</Link> : null}
      </form>
      <p className="muted small" role="status" id="pr-count">
        {shown.length === 1 ? '1 issue' : `${shown.length.toLocaleString('en-US')} issues`}
        {q ? ` for "${q}"` : ' in the next five weeks'}
      </p>
      {shown.length ? (
        <div className="panel">
          <ReleaseWeeks
            releases={shown}
            today={today}
            group="public-release-week"
            // The cover is a link to Metron, where the picture is; Longbox does not show it.
            beside={(r) => {
              const cover = metronLink(r.i)
              return cover ? <a className="small" href={cover} target="_blank" rel="noreferrer" aria-label={`See the cover of ${r.s} #${r.n} (opens Metron in a new tab)`}>See cover ↗</a> : null
            }}
          />
        </div>
      ) : (
        <p className="empty">No issue of that series is due in the next five weeks.</p>
      )}
      <div className="panel rel-cta">
        <div>
          <h2>Follow your series</h2>
          <p className="muted">
            Add the books you own and Longbox shows which of these are in the runs you collect, lets you mark an issue bought on the day it
            comes out, and keeps a list of the ones you are missing.
          </p>
        </div>
        <Link className="btn key" href={SIGNUP}>Start your collection free</Link>
      </div>
      <p className="muted small"><ReleaseCredit /></p>
    </section>
  )
}
