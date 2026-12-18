import type { Metadata } from 'next'
import Link from 'next/link'
import { after } from 'next/server'
import { Suspense } from 'react'
import { BookGrid, type GridBook } from '@/components/book-grid'
import { GoneFollows } from '@/components/gone-follows'
import { GrowthChart } from '@/components/growth-chart'
import { SubmitButton } from '@/components/submit-button'
import { requireUser } from '@/lib/auth'
import { markLabels, money, type Book, type Listing } from '@/lib/books'
import { loadLongboxPrices, loadSkippedSeries, loadWishlist, wishKey } from '@/lib/collection'
import { loadConnections } from '@/lib/connections'
import { followChange, goneFollows, loadFollows, type Follow } from '@/lib/follows'
import { collectionGrowth } from '@/lib/growth'
import { isNewTo, loadOffers } from '@/lib/offers'
import { photoUrl } from '@/lib/env'
import { loadReleases, refreshReleases, releasesOn, type Release } from '@/lib/releases'
import { issueKey, issueNumber, splitVolume, titleKey } from '@/lib/series'
import { createAdminClient } from '@/lib/supabase/server'
import { boughtRelease } from './actions'
import { allRows } from '@/lib/supabase/all-rows'

export const metadata: Metadata = { title: 'Home' }

export default function HomePage() {
  return (
    <>
      <section className="stack">
        <h1>Home</h1>
      </section>
      <Suspense fallback={<p className="muted">Loading your dashboard</p>}>
        <Dashboard />
      </Suspense>
    </>
  )
}

type Owned = Pick<Book, 'id' | 'title' | 'issue' | 'value_cents' | 'paid_cents' | 'cover_price_cents' | 'created_at'>
type Offer = Listing & { updated_at: string }

const LISTING_COLUMNS = 'id, owner_id, seller, title, issue, publisher, variant, signature, signed_by, remarked, remark_by, year, grade, grade_source, ask_cents, for_trade, photo_front, stock_cover, updated_at'

const toGrid = (l: Offer, followed?: Map<string, Follow>): GridBook => ({
  id: l.id,
  title: l.title,
  issue: l.issue,
  publisher: l.publisher,
  variantNote: l.variant,
  marks: markLabels(l),
  year: l.year,
  grade: l.grade === null ? null : Number(l.grade),
  source: l.grade_source,
  photo: photoUrl(l.photo_front),
  stock: l.stock_cover,
  askCents: l.ask_cents,
  forTrade: l.for_trade,
  seller: l.seller,
  follow: followed ? { on: followed.has(l.id), change: followed.has(l.id) ? followChange(followed.get(l.id)!, l) : null } : undefined,
})

/** "Wednesday, Dec 9", for a date like "2026-12-09". */
const noon = (d: string) => new Date(`${d}T12:00:00Z`)
const part = (d: string, options: Intl.DateTimeFormatOptions) => noon(d).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
/** The Monday of the week a day falls in, as "2026-12-14". */
const mondayOf = (d: string) => {
  const day = noon(d)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return day.toISOString().slice(0, 10)
}
/** "Dec 14 to 20", or "Dec 28 to Jan 3" across a month end. */
const weekRange = (monday: string) => {
  const sunday = noon(monday)
  sunday.setUTCDate(sunday.getUTCDate() + 6)
  const end = sunday.toISOString().slice(0, 10)
  return `${part(monday, { month: 'short', day: 'numeric' })} to ${part(end, monday.slice(5, 7) === end.slice(5, 7) ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`
}
const releaseDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })

async function Dashboard() {
  const { supabase, userId } = await requireUser()
  const [booksQuery, runsQuery, wishes, listingsQuery, connections, askedQuery, longbox, skipped, follows, offers] = await Promise.all([
    allRows((from, to) => supabase.from('books').select('id, title, issue, value_cents, paid_cents, cover_price_cents, created_at').eq('owner_id', userId).order('created_at').order('id').range(from, to)),
    supabase.from('series_runs').select('title').eq('owner_id', userId).limit(2000),
    loadWishlist(supabase, userId),
    supabase.from('listings').select(LISTING_COLUMNS).neq('owner_id', userId).order('updated_at', { ascending: false }).limit(1000),
    loadConnections(supabase, userId),
    supabase.from('connections').select('requester_id', { count: 'exact', head: true }).eq('addressee_id', userId).is('accepted_at', null),
    loadLongboxPrices(supabase),
    loadSkippedSeries(supabase, userId),
    loadFollows(supabase, userId),
    loadOffers(supabase, userId),
  ])
  if (booksQuery.error) throw new Error(booksQuery.error.message)
  const books = (booksQuery.data as Owned[]).map((b) => ({ ...b, longbox_cents: longbox.get(b.id) ?? null }))
  const listings = (listingsQuery.data ?? []) as Offer[]
  const asked = askedQuery.count ?? 0

  const { count, worth, total, end: now } = collectionGrowth(books)

  // The series this member follows: every series they own a book from, and every one they track.
  // A title that names its run ("Iron Man (2024)") follows the series by its plain name too.
  const following = new Set([...books.map((b) => b.title), ...((runsQuery.data ?? []) as { title: string }[]).map((r) => r.title)].flatMap((title) => [titleKey(title), titleKey(splitVolume(title).base)]))
  // Less the ones they have said they are not collecting.
  for (const key of skipped) following.delete(key)
  const calendarOn = releasesOn()
  const { releases, ready } = calendarOn ? await loadReleases(supabase, following) : { releases: [] as Release[], ready: false }
  if (calendarOn) {
    const admin = createAdminClient()
    // Once the page has gone out, bring the saved calendar up to date for everyone.
    if (admin) after(() => refreshReleases(admin))
  }
  // Issues on the calendar the member already has, so "I bought it" is not offered twice.
  const have = new Set(books.map((b) => `${titleKey(b.title)}#${issueKey(b.issue)}`))
  const today = new Date().toISOString().slice(0, 10)
  // The calendar, a week at a time (weeks start on Monday), and within a week by the day issues reach shops.
  const weeks = new Map<string, Map<string, Release[]>>()
  for (const r of releases.slice(0, 200)) {
    const monday = mondayOf(r.d)
    if (!weeks.has(monday)) weeks.set(monday, new Map())
    const days = weeks.get(monday)!
    days.set(r.d, [...(days.get(r.d) ?? []), r])
  }
  const thisMonday = mondayOf(today)

  // Wishlist books another member has listed.
  const wanted = new Set(wishes.map((w) => wishKey(w.title_key, w.issue)))
  const wishOffers = listings.filter((l) => wanted.has(wishKey(titleKey(l.title), l.issue))).slice(0, 12)
  wishOffers.sort((a, b) => a.title.localeCompare(b.title) || (issueNumber(a.issue) ?? Infinity) - (issueNumber(b.issue) ?? Infinity) || (a.ask_cents ?? Infinity) - (b.ask_cents ?? Infinity))

  // What the member's connections have listed lately.
  const friends = new Set(connections.connected.map((c) => c.id))
  const friendOffers = listings.filter((l) => friends.has(l.owner_id)).slice(0, 12)

  // Listings the member follows: the ones that changed first, then the rest; and the ones that have come down.
  const followed = new Map(follows.map((f) => [f.book_id, f]))
  const watching = listings.filter((l) => followed.has(l.id)).map((l) => ({ l, change: followChange(followed.get(l.id)!, l) }))
  watching.sort((a, b) => Number(Boolean(b.change)) - Number(Boolean(a.change)) || Number(b.change?.good ?? false) - Number(a.change?.good ?? false))
  const changed = watching.filter((w) => w.change).length
  const gone = await goneFollows(supabase, follows, new Set(listings.map((l) => l.id)))
  const news = changed + gone.length

  const offerNews = offers.filter((o) => isNewTo(o, userId)).length

  return (
    <>
      {offerNews ? (
        <p className="note good" id="offer-news" role="status">
          {offerNews === 1 ? 'An offer has something new for you.' : `${offerNews} offers have something new for you.`} <Link href="/offers">Open your offers</Link>
        </p>
      ) : null}
      {news ? (
        <p className="note good" id="follow-news" role="status">
          {news === 1 ? 'A listing you follow has changed.' : `${news} listings you follow have changed.`} <a href="#follows">See what changed</a>
        </p>
      ) : null}
      {asked ? (
        <p className="note good" id="asked" role="status">
          {asked === 1 ? 'A member has asked to connect with you.' : `${asked} members have asked to connect with you.`}{' '}
          <Link href="/connections">See the request{asked === 1 ? '' : 's'}</Link>
        </p>
      ) : null}

      <section className="hero" id="growth">
        <div className="panel stack">
          <span className="lbl">Issues in your collection</span>
          <p className="bignum small-big"><span>{books.length.toLocaleString('en-US')}</span></p>
          <GrowthChart points={count} kind="count" label="Issues" end={now} />
        </div>
        <div className="panel stack">
          <span className="lbl">Collection value</span>
          <p className="bignum small-big"><span>{money(total)}</span></p>
          <GrowthChart points={worth} kind="money" label="Value" end={now} />
          <p className="muted small">
            Each book counts for its Longbox recommended price, or your own figures where Longbox has not set one, as
            they stand today, from the day you added it. <Link href="/shelf">Open your collection</Link>
          </p>
        </div>
      </section>

      <section className="panel stack" id="releases">
        <h2>Coming soon in your series</h2>
        {!calendarOn ? (
          <p className="muted">The release calendar is not switched on yet. When it is, new issues in the series you collect will be listed here by the day they reach the shops.</p>
        ) : weeks.size ? (
          <div className="weeks">
            {[...weeks].map(([monday, days], i) => {
              const count = [...days.values()].reduce((n, list) => n + list.length, 0)
              const gap = Math.round((noon(monday).getTime() - noon(thisMonday).getTime()) / (7 * 86_400_000))
              return (
                // One week open at a time, so the list stays short on a phone. The first week starts open.
                <details className="week" key={monday} name="release-week" open={i === 0}>
                  <summary>
                    <span className="week-name">{gap <= 0 ? 'This week' : gap === 1 ? 'Next week' : `Week of ${part(monday, { month: 'short', day: 'numeric' })}`}</span>
                    <span className="muted small">{weekRange(monday)}</span>
                    <span className="chip">{count === 1 ? '1 issue' : `${count} issues`}</span>
                  </summary>
                  {[...days].map(([d, issues]) => (
                    <div className="cal-day" key={d}>
                      <div className={d <= today ? 'cal-tile out' : 'cal-tile'} aria-hidden="true">
                        <small>{part(d, { weekday: 'short' })}</small>
                        <b>{part(d, { day: 'numeric' })}</b>
                        <small>{part(d, { month: 'short' })}</small>
                      </div>
                      <div className="cal-list">
                        <h3 className="cal-date">{releaseDay(d)}{d <= today ? <span className="chip ok" style={{ marginLeft: 8 }}>Out now</span> : null}</h3>
                        <ul className="rows">
                          {issues.map((r) => (
                            <li key={`${r.k}#${r.y}#${r.n}`}>
                              <div><b>{r.s} #{r.n}</b>{r.y ? <span className="muted small"> {r.y} series</span> : null}</div>
                              {have.has(`${r.k}#${issueKey(r.n)}`) ? (
                                <span className="chip ok">In your collection</span>
                              ) : (
                                <form className="acts" action={boughtRelease.bind(null, { title: r.s, issue: r.n, year: Number((r.c ?? r.d).slice(0, 4)) })}>
                                  <SubmitButton className="btn small" busy="Adding">I bought it</SubmitButton>
                                  <Link className="btn ghost small" href={`/wishlist?${new URLSearchParams({ title: r.s, issue: r.n })}`}>Add to wishlist</Link>
                                </form>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ))}
                </details>
              )
            })}
          </div>
        ) : (
          <p className="muted">
            {ready
              ? 'Nothing new is due in the next five weeks in the series you collect or track.'
              : 'The calendar is being filled in. Check back in a minute.'}
          </p>
        )}
        {calendarOn ? (
          <p className="muted small">
            New issues in every series you own a book from or track, by the day they reach shops. Tap a week to open it. Release dates from{' '}
            <a href="https://metron.cloud" target="_blank" rel="noreferrer">Metron</a>, licensed under{' '}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. Dates can move.
          </p>
        ) : null}
      </section>

      <section className="stack" id="wish-offers" style={{ gap: 18 }}>
        <h2>From your wishlist, for sale now</h2>
        {wishOffers.length ? (
          <BookGrid books={wishOffers.map((l) => toGrid(l, followed))} variant="market" empty="" plain />
        ) : (
          <p className="muted">
            {wishes.length ? 'Nobody has listed a book from your wishlist yet. They will show here when someone does.' : <>Your wishlist is empty. <Link href="/wishlist">Add the books you are looking for</Link> and they will show here when a member lists one.</>}
          </p>
        )}
      </section>

      {follows.length ? (
        <section className="stack" id="follows" style={{ gap: 18 }}>
          <h2>Listings you follow</h2>
          <GoneFollows gone={gone} />
          {watching.length ? (
            <>
              <BookGrid books={watching.slice(0, 12).map((w) => toGrid(w.l, followed))} variant="market" empty="" plain />
              <p className="muted small">
                {changed ? '' : 'No price changes yet. '}
                <Link href="/market?show=following">{watching.length > 12 ? `See all ${watching.length} in the Marketplace` : 'See them in the Marketplace'}</Link>
              </p>
            </>
          ) : null}
        </section>
      ) : null}

      <section className="stack" id="friend-offers" style={{ gap: 18 }}>
        <h2>Newly listed by your connections</h2>
        {friendOffers.length ? (
          <BookGrid books={friendOffers.map((l) => toGrid(l, followed))} variant="market" empty="" plain />
        ) : (
          <p className="muted">
            {friends.size ? 'None of your connections has a book listed right now.' : <>You have no connections yet. <Link href="/connections">Find a member</Link> to see what they list.</>}
          </p>
        )}
      </section>
    </>
  )
}
