import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import { money, type Listing } from '@/lib/books'
import { loadWishlist, wishKey } from '@/lib/collection'
import { issueNumber, titleKey } from '@/lib/series'
import { addWish, removeWish } from './actions'

export const metadata: Metadata = { title: 'Wishlist' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function WishlistPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Wishlist</h1>
        <p className="muted lede-sm">
          The books you are hunting for. Add them here, or from the missing issues on your Series page. A book comes
          off the list by itself when you add it to your collection.
        </p>
      </section>
      <section className="two">
        <Suspense fallback={<p className="muted">Loading your wishlist</p>}>
          <Wishes {...props} />
        </Suspense>
        <form className="panel form" action={addWish}>
          <h2>Add a book you want</h2>
          <Suspense fallback={<WishFields title="" issue="" />}>
            <KnownWish {...props} />
          </Suspense>
          <div className="row2">
            <div className="field"><label htmlFor="w-max">Most I would pay ($)</label><input id="w-max" name="max" type="number" min={0} step={0.01} inputMode="decimal" placeholder="Optional" /></div>
            <div className="field"><label htmlFor="w-note">Note</label><input id="w-note" name="note" type="text" maxLength={280} placeholder="Optional" /></div>
          </div>
          <p className="muted small">Only you see your wishlist.</p>
          <div><button className="btn key" type="submit">Add to wishlist</button></div>
        </form>
      </section>
    </>
  )
}

function WishFields({ title, issue }: { title: string; issue: string }) {
  return (
    <div className="row2" key={`${title}#${issue}`}>
      <div className="field"><label htmlFor="w-title">Title</label><input id="w-title" name="title" type="text" required maxLength={120} autoComplete="off" placeholder="Daredevil" defaultValue={title} /></div>
      <div className="field"><label htmlFor="w-issue">Issue</label><input id="w-issue" name="issue" type="text" required maxLength={12} autoComplete="off" placeholder="168" defaultValue={issue} /></div>
    </div>
  )
}

/** The title and issue boxes, filled in when the member arrives from a release on their dashboard. */
async function KnownWish({ searchParams }: Props) {
  const query = await searchParams
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
  return <WishFields title={text(query.title, 120)} issue={text(query.issue, 12)} />
}

async function Wishes({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  const [wishes, listings] = await Promise.all([
    loadWishlist(supabase, userId),
    supabase.from('listings').select('title, issue, ask_cents').neq('owner_id', userId).limit(1000),
  ])

  // Which wishlist books another member has listed right now, and the lowest asking price.
  const offers = new Map<string, { count: number; from: number | null }>()
  for (const l of (listings.data ?? []) as Pick<Listing, 'title' | 'issue' | 'ask_cents'>[]) {
    const key = wishKey(titleKey(l.title), l.issue)
    const seen = offers.get(key) ?? { count: 0, from: null }
    const from = l.ask_cents === null ? seen.from : Math.min(seen.from ?? Infinity, l.ask_cents)
    offers.set(key, { count: seen.count + 1, from })
  }

  wishes.sort(
    (a, b) =>
      a.title.localeCompare(b.title) ||
      (issueNumber(a.issue) ?? Infinity) - (issueNumber(b.issue) ?? Infinity) ||
      a.issue.localeCompare(b.issue),
  )

  return (
    <div className="panel">
      <h2>{wishes.length ? `${wishes.length} ${wishes.length === 1 ? 'book' : 'books'} wanted` : 'Nothing on your list yet'}</h2>
      {query.error ? (
        <p className="note bad" role="alert" style={{ marginTop: 10 }}>
          {query.error === 'missing' ? 'A wishlist book needs a title and an issue.' : 'That change could not be saved. Try again.'}
        </p>
      ) : null}
      {wishes.length === 0 ? (
        <p className="muted" style={{ marginTop: 10 }}>
          Add a book with the form, or open a series on your <Link href="/series">Series page</Link> and choose the
          issues you are missing.
        </p>
      ) : (
        <ul className="rows">
          {wishes.map((w) => {
            const offer = offers.get(wishKey(w.title_key, w.issue))
            const got = `/add?title=${encodeURIComponent(w.title)}&issue=${encodeURIComponent(w.issue)}${w.publisher ? `&publisher=${encodeURIComponent(w.publisher)}` : ''}`
            return (
              <li key={w.id}>
                <div>
                  <b>{w.title} #{w.issue}</b>
                  <p className="muted small">
                    {[w.publisher, w.max_cents ? `Up to ${money(w.max_cents)}` : null, w.note].filter(Boolean).join(' · ')}
                  </p>
                  {offer ? (
                    <p className="small">
                      <Link href={`/market?q=${encodeURIComponent(`${w.title} ${w.issue}`)}`}>
                        {offer.count === 1 ? 'A member has this listed' : `${offer.count} members have this listed`}
                        {offer.from ? `, from ${money(offer.from)}` : ''}
                      </Link>
                    </p>
                  ) : null}
                </div>
                <div className="acts">
                  <Link className="btn small" href={got}>I got it</Link>
                  <form action={removeWish.bind(null, w.id)}>
                    <button className="btn ghost small" type="submit" aria-label={`Remove ${w.title} #${w.issue} from my wishlist`}>Remove</button>
                  </form>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
