import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { Cover, Stamp } from '@/components/book-bits'
import { FollowButton } from '@/components/book-grid'
import { SubmitButton } from '@/components/submit-button'
import { requireUser } from '@/lib/auth'
import { bookName, markLabels, money, priceInput, variantLabel, type Listing } from '@/lib/books'
import { photoUrl } from '@/lib/env'
import { followChange, loadFollows } from '@/lib/follows'
import { offerLine, OFFER_COLUMNS, type Offer } from '@/lib/offers'
import { makeOffer } from '@/app/(app)/offers/actions'

export const metadata: Metadata = { title: 'Listing' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function ListingPage(props: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading the listing</p>}>
      <ListingView {...props} />
    </Suspense>
  )
}

type Full = Listing & { grade_low: number | null; grade_high: number | null }

async function ListingView({ params, searchParams }: Props) {
  const [{ id }, query, { supabase, userId }] = await Promise.all([params, searchParams, requireUser()])
  const valid = /^[0-9a-f-]{36}$/i.test(id)
  const [{ data: found }, { data: mine }, follows] = await Promise.all([
    valid
      ? supabase.from('listings').select('id, owner_id, seller, title, issue, publisher, variant, signature, signed_by, remarked, remark_by, year, note, grade, grade_source, grade_low, grade_high, ask_cents, for_trade, photo_front, stock_cover').eq('id', id).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    valid ? supabase.from('offers').select(OFFER_COLUMNS).eq('book_id', id).eq('buyer_id', userId).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    loadFollows(supabase, userId),
  ])
  if (!found) {
    return (
      <section className="stack">
        <h1>Listing taken down</h1>
        <p className="muted">This book is no longer listed. It may have been sold, or the member took it off sale.</p>
        <div><Link className="btn" href="/market">Back to the Marketplace</Link></div>
      </section>
    )
  }
  const l = found as Full
  // A member's own listing is managed on the book's own page.
  if (l.owner_id === userId) redirect(`/book/${l.id}`)
  const offer = mine as Offer | null
  const follow = follows.find((f) => f.book_id === l.id)
  const grade = l.grade === null ? null : Number(l.grade)
  const problem = typeof query.error === 'string' ? query.error.slice(0, 200) : null
  const facts = [l.publisher, l.year, l.variant ? variantLabel(l.variant) : null, ...markLabels(l)].filter(Boolean).join(' · ')

  return (
    <>
      <p className="small"><Link href="/market">Back to the Marketplace</Link></p>
      <section className="detail" id="listing">
        <div className="detail-side">
          <Cover book={l} src={photoUrl(l.photo_front)} stock={l.stock_cover} />
          {!l.photo_front ? (
            <p className="note" id="no-photo">
              {l.stock_cover ? 'This is a stock picture of the issue, not this copy.' : 'There is no photo of this copy.'} {l.seller} has not added
              one, so ask for photos in a message before you agree a price.
            </p>
          ) : null}
          <div className="stack">
            <Stamp grade={grade} source={l.grade_source} big />
            <p className="muted small" id="condition-note">
              {grade === null
                ? 'The seller has not set a condition.'
                : l.grade_source === 'certified'
                  ? 'The grade on the grading company\'s case, as entered by the seller.'
                  : 'The condition as the seller describes it. Check the photos and ask questions before you agree a price.'}
            </p>
          </div>
        </div>
        <div className="detail-main">
          <div className="stack">
            <h1>{bookName(l)}</h1>
            {facts ? <p className="muted">{facts}</p> : null}
            <p className="ask">
              <span className="num">{l.ask_cents ? money(l.ask_cents) : 'Trade only'}</span>
              {l.ask_cents && l.for_trade ? <span className="chip trade">Open to trades</span> : null}
            </p>
            <p className="muted">Offered by {l.seller}</p>
            {l.note ? <p>{l.note}</p> : null}
            <FollowButton book={{ id: l.id, title: l.title, issue: l.issue, follow: { on: Boolean(follow), change: follow ? followChange(follow, l) : null } }} showChange />
          </div>

          {offer ? (
            <div className="box" id="my-offer">
              <h3>Your offer</h3>
              <p>{offerLine(offer, userId, l.seller)}</p>
              <div><Link className="btn" href={`/offers/${offer.id}`}>Open your offer and messages</Link></div>
            </div>
          ) : (
            <form className="box" id="make-offer" action={makeOffer.bind(null, l.id, 'listing')}>
              <h3>Make an offer</h3>
              {problem ? <p className="note bad" role="alert">{problem}</p> : null}
              <div className="field">
                <label htmlFor="mo-amount">Your offer ($)</label>
                <input id="mo-amount" name="amount" type="number" min={1} step={0.01} inputMode="decimal" required defaultValue={priceInput(l.ask_cents)} placeholder="0.00" />
              </div>
              <div className="field">
                <label htmlFor="mo-note">Message to {l.seller} (optional)</label>
                <textarea id="mo-note" name="note" rows={3} maxLength={1000} placeholder={l.ask_cents ? 'Ask a question, or say how you would pay' : 'Say what you would trade, or ask a question'} />
              </div>
              <div><SubmitButton className="btn key" busy="Sending">Send offer</SubmitButton></div>
              <p className="muted small">
                {l.seller} can accept, decline or come back with another price, and you can message each other.
                Longbox does not handle the money or the shipping; you arrange those between you.
              </p>
            </form>
          )}
        </div>
      </section>
    </>
  )
}
