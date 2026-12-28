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
import { follows as inSeries, loadReleases, refreshReleases, releasesOn, type Release } from '@/lib/releases'
import { issueKey, issueNumber, splitVolume, titleKey } from '@/lib/series'
import { createAdminClient } from '@/lib/supabase/server'
import { boughtRelease, followCharacter, seenNewSeries, unfollowCharacter } from './actions'
import { FOLLOW_LIMIT, newSeriesFor } from '@/lib/character-follows'
import { KNOWN_CHARACTERS, characterOf } from '@/lib/characters'
import { releaseDay } from '@/lib/release-dates'
import { ReleaseCovers } from '@/components/release-covers'
import { ReleaseCredit, ReleaseWeeks } from '@/components/release-weeks'
import { allRows } from '@/lib/supabase/all-rows'

export const metadata: Metadata = { title: 'Home' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function HomePage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Home</h1>
      </section>
      <Suspense fallback={<p className="muted">Loading your dashboard</p>}>
        <Dashboard {...props} />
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

async function Dashboard({ searchParams }: Props) {
  const query = await searchParams
  const { supabase, userId } = await requireUser()
  const [booksQuery, runsQuery, wishes, listingsQuery, connections, askedQuery, longbox, skipped, follows, offers, charactersQuery, seenQuery] = await Promise.all([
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
    // The characters the member follows, and the new series they have already been told about.
    supabase.from('character_follows').select('character, character_key').eq('owner_id', userId).order('character').limit(FOLLOW_LIMIT),
    supabase.from('member_details').select('character_seen').eq('id', userId).maybeSingle(),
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
  // Every issue on the calendar, and the ones in this member's series.
  const { releases: everything, ready } = calendarOn ? await loadReleases(supabase, null) : { releases: [] as Release[], ready: false }
  const mine = everything.filter((r) => inSeries(following, r.k))
  if (calendarOn) {
    const admin = createAdminClient()
    // Once the page has gone out, bring the saved calendar up to date for everyone.
    if (admin) after(() => refreshReleases(admin))
  }
  // Which list is showing: the member's series, or every release. Their series when it has
  // anything coming, unless they asked for everything.
  const showAll = query.show === 'all' || (query.show !== 'mine' && mine.length === 0)
  const releases = showAll ? everything.slice(0, 800) : mine.slice(0, 200)
  // Issues on the calendar the member already has, so "I bought it" is not offered twice.
  const have = new Set(books.map((b) => `${titleKey(b.title)}#${issueKey(b.issue)}`))
  const today = new Date().toISOString().slice(0, 10)

  // New series on the calendar for the characters the member follows. One they own or have said "Got it" to is not news.
  const characters = (charactersQuery.data ?? []) as { character: string; character_key: string }[]
  const told = new Set(Array.isArray(seenQuery.data?.character_seen) ? (seenQuery.data.character_seen as string[]) : [])
  const newSeries = newSeriesFor(everything, characters.map((c) => c.character)).map((a) => {
    const owned = have.has(`${a.release.k}#${issueKey(a.release.n)}`)
    return { ...a, owned, fresh: !owned && !told.has(a.id) }
  })
  const characterNews = newSeries.filter((a) => a.fresh)
  // Characters to suggest: the ones Longbox knows that the member has the most books of, and does not follow yet.
  const followedNames = new Set(characters.map((c) => c.character))
  const tally = new Map<string, number>()
  for (const b of books) {
    const name = characterOf(b.title)
    if (KNOWN_CHARACTERS.includes(name) && !followedNames.has(name)) tally.set(name, (tally.get(name) ?? 0) + 1)
  }
  const suggested = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6).map(([name]) => name)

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
      {characterNews.length ? (
        <p className="note good" id="character-news" role="status">
          {characterNews.length === 1
            ? `A new ${characterNews[0].character} series is on the way: ${characterNews[0].release.s} #1.`
            : `${characterNews.length} new series are on the way for characters you follow.`}{' '}
          <a href="#characters">See {characterNews.length === 1 ? 'it' : 'them'}</a>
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
        <div className="toolbar">
          <h2>{showAll ? 'New comics coming out' : 'Coming soon in your series'}</h2>
          {calendarOn ? (
            <div className="seg" role="group" aria-label="Which releases to show">
              <Link className={showAll ? '' : 'on'} id="rel-mine" href="/home?show=mine#releases" scroll={false} aria-current={showAll ? undefined : 'true'}>
                Your series <span className="num">{mine.length}</span>
              </Link>
              <Link className={showAll ? 'on' : ''} id="rel-all" href="/home?show=all#releases" scroll={false} aria-current={showAll ? 'true' : undefined}>
                All releases <span className="num">{everything.length}</span>
              </Link>
            </div>
          ) : null}
        </div>
        {!calendarOn ? (
          <p className="muted">The release calendar is not switched on yet. When it is, new issues will be listed here by the day they reach the shops.</p>
        ) : releases.length ? (
          <ReleaseWeeks
            releases={releases}
            today={today}
            group="release-week"
            // The "Your series" mark sits with the name, not with the buttons, so on a phone the two buttons keep their full width.
            below={(r) => (
              <>
                {showAll && inSeries(following, r.k) ? <> <span className="chip mine">Your series</span></> : null}
                {r.m ? <ReleaseCovers id={r.m} name={`${r.s} #${r.n}`} /> : null}
              </>
            )}
            beside={(r) =>
              have.has(`${r.k}#${issueKey(r.n)}`) ? (
                <span className="chip ok">In your collection</span>
              ) : (
                <form className="acts" action={boughtRelease.bind(null, { title: r.s, issue: r.n, year: Number((r.c ?? r.d).slice(0, 4)) })}>
                  <SubmitButton className="btn small" busy="Adding">I bought it</SubmitButton>
                  <Link className="btn ghost small" href={`/wishlist?${new URLSearchParams({ title: r.s, issue: r.n })}`}>Add to wishlist</Link>
                </form>
              )
            }
          />
        ) : (
          <p className="muted" id="rel-none">
            {!ready
              ? 'The calendar is being filled in. Check back in a minute.'
              : showAll
                ? 'Nothing is on the calendar for the next five weeks yet.'
                : 'Nothing new is due in the next five weeks in the series you collect or track.'}{' '}
            {ready && !showAll && everything.length ? <Link href="/home?show=all#releases" scroll={false}>See every release</Link> : null}
          </p>
        )}
        {calendarOn ? (
          <p className="muted small">
            {showAll
              ? 'Every new issue on the calendar, by the day it reaches shops. Tap a week to open it.'
              : 'New issues in every series you own a book from or track, by the day they reach shops. Tap a week to open it.'}{' '}
            <ReleaseCredit />
          </p>
        ) : null}
      </section>

      <section className="panel stack" id="characters">
        <div className="toolbar">
          <h2>Characters you follow</h2>
          {characterNews.length > 1 ? (
            <form action={seenNewSeries.bind(null, characterNews.map((a) => a.id))}>
              <SubmitButton className="btn ghost small" busy="Saving">Mark all as seen</SubmitButton>
            </form>
          ) : null}
        </div>
        <p className="muted small">
          Follow a character and Longbox tells you here when a new series, mini-series, annual or one-shot with them is on the
          release calendar, up to five weeks before it reaches shops.
        </p>
        {characters.length ? (
          <ul className="follow-list" id="followed-characters">
            {characters.map((c) => (
              <li key={c.character_key}>
                <form action={unfollowCharacter.bind(null, c.character_key)}>
                  <span>{c.character}</span>
                  <button type="submit" aria-label={`Stop following ${c.character}`} title={`Stop following ${c.character}`}>×</button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        {!characters.length ? null : !calendarOn ? (
          <p className="muted">The release calendar is not switched on yet, so there is nothing to tell you about.</p>
        ) : newSeries.length ? (
          <ul className="rows" id="new-series">
            {newSeries.map((a) => (
              <li key={a.id}>
                <div>
                  {a.fresh ? <span className="chip sale" style={{ marginRight: 8 }}>New</span> : null}
                  <b>{`${a.release.s} #1`}</b>
                  <br />
                  <span className="muted small">
                    {a.character} · {a.release.d <= today ? 'Out now' : `Out ${releaseDay(a.release.d)}`}
                    {a.release.y ? ` · ${a.release.y} series` : ''}
                  </span>
                  {a.release.m ? <ReleaseCovers id={a.release.m} name={`${a.release.s} #1`} /> : null}
                </div>
                {a.owned ? (
                  <span className="chip ok">In your collection</span>
                ) : (
                  <div className="acts">
                    <form action={boughtRelease.bind(null, { title: a.release.s, issue: a.release.n, year: Number((a.release.c ?? a.release.d).slice(0, 4)) })}>
                      <SubmitButton className="btn small" busy="Adding">I bought it</SubmitButton>
                    </form>
                    <Link className="btn ghost small" href={`/wishlist?${new URLSearchParams({ title: a.release.s, issue: a.release.n })}`}>Add to wishlist</Link>
                    {a.fresh ? (
                      <form action={seenNewSeries.bind(null, [a.id])}>
                        <SubmitButton className="btn ghost small" busy="Saving">Got it</SubmitButton>
                      </form>
                    ) : null}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" id="no-new-series">No new series for your characters in the next five weeks. Longbox will tell you here when one is announced.</p>
        )}
        {characters.length < FOLLOW_LIMIT ? (
          <div className="stack" style={{ gap: 8 }}>
            <form className="toolbar" action={followCharacter} id="follow-character">
              <input id="fc-name" type="text" name="character" list="fc-known" required maxLength={40} placeholder="Character or team, for example Batman" aria-label="Character or team to follow" style={{ maxWidth: 340 }} autoComplete="off" />
              <datalist id="fc-known">
                {KNOWN_CHARACTERS.map((name) => <option key={name} value={name} />)}
              </datalist>
              <SubmitButton className="btn small" busy="Following">Follow</SubmitButton>
            </form>
            {suggested.length ? (
              <div className="acts" id="fc-suggested">
                <span className="muted small">From your collection:</span>
                {suggested.map((name) => (
                  <form key={name} action={followCharacter}>
                    <input type="hidden" name="character" value={name} />
                    <button className="btn ghost small" type="submit">+ {name}</button>
                  </form>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="muted small">You follow {FOLLOW_LIMIT} characters, which is the most one member can. Stop following one to add another.</p>
        )}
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
