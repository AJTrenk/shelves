import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { after } from 'next/server'
import { Suspense } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { requireUser } from '@/lib/auth'
import { money, priceInput } from '@/lib/books'
import { handlesOf, OFFER_COLUMNS, offerLine, type Offer } from '@/lib/offers'
import { makeOffer, respondToOffer, sayOnOffer } from '../actions'

export const metadata: Metadata = { title: 'Offer' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function OfferPage(props: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading the offer</p>}>
      <Thread {...props} />
    </Suspense>
  )
}

type Message = { id: string; sender_id: string; body: string; created_at: string }

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })

async function Thread({ params, searchParams }: Props) {
  const [{ id }, query, { supabase, userId }] = await Promise.all([params, searchParams, requireUser()])
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const [{ data: found }, { data: said }] = await Promise.all([
    supabase.from('offers').select(OFFER_COLUMNS).eq('id', id).limit(1).maybeSingle(),
    supabase.from('offer_messages').select('id, sender_id, body, created_at').eq('offer_id', id).order('created_at').limit(500),
  ])
  if (!found) notFound()
  const o = found as Offer
  const messages = (said ?? []) as Message[]
  const buying = o.buyer_id === userId
  const [names, { data: listing }] = await Promise.all([
    handlesOf(supabase, [o.buyer_id, o.seller_id]),
    supabase.from('listings').select('id, ask_cents').eq('id', o.book_id).limit(1).maybeSingle(),
  ])
  const them = names.get(buying ? o.seller_id : o.buyer_id) ?? 'a member'
  const problem = typeof query.error === 'string' ? query.error.slice(0, 200) : null
  // Opening the thread is what marks it read.
  after(async () => {
    await supabase.rpc('offer_seen', { p_offer: o.id })
  })

  const settled = o.status === 'accepted'
  const canReoffer = buying && !settled && Boolean(listing)

  return (
    <>
      <section className="stack">
        <p className="small"><Link href="/offers">Back to offers</Link></p>
        <h1>{o.title} #{o.issue}</h1>
        <p className="muted">
          {buying ? `Your offer to ${them}` : `Offer from ${them}`}
          {listing ? <>. Asking {listing.ask_cents ? money(listing.ask_cents as number) : 'trade only'}. <Link href={buying ? `/market/${o.book_id}` : `/book/${o.book_id}`}>See the {buying ? 'listing' : 'book'}</Link></> : '. This book is no longer listed.'}
        </p>
      </section>

      <section className="panel stack" id="offer">
        <p className="offer-line">{offerLine(o, userId, them)}</p>
        {problem ? <p className="note bad" role="alert">{problem}</p> : null}

        {settled ? (
          <p className="note good">
            Sort out payment and shipping in the messages below. Longbox does not handle the money or the shipping, so
            only pay or ship once you are both happy with the plan.
            {!buying && listing ? <> When the book has changed hands, <Link href={`/book/${o.book_id}`}>record the sale on the book&apos;s page</Link> to take it out of your collection.</> : null}
          </p>
        ) : null}

        {!buying && o.status === 'open' ? (
          <div className="offer-acts">
            <form action={respondToOffer.bind(null, o.id, 'accept')}>
              <SubmitButton className="btn key" busy="Accepting">Accept {money(o.amount_cents)}</SubmitButton>
            </form>
            <form className="inline" action={respondToOffer.bind(null, o.id, 'counter')}>
              <label className="lbl" htmlFor="o-counter">Or name your price ($)</label>
              <input id="o-counter" name="amount" type="number" min={1} step={0.01} inputMode="decimal" required defaultValue={priceInput(o.ask_cents)} />
              <SubmitButton className="btn" busy="Sending">Send price</SubmitButton>
            </form>
            <form action={respondToOffer.bind(null, o.id, 'decline')}>
              <SubmitButton className="btn ghost" busy="Declining">Decline</SubmitButton>
            </form>
          </div>
        ) : null}

        {buying && o.status === 'countered' ? (
          <div className="offer-acts">
            <form action={respondToOffer.bind(null, o.id, 'accept')}>
              <SubmitButton className="btn key" busy="Accepting">Accept {money(o.counter_cents ?? 0)}</SubmitButton>
            </form>
          </div>
        ) : null}

        {canReoffer ? (
          <div className="offer-acts">
            <form className="inline" action={makeOffer.bind(null, o.book_id, 'thread')}>
              <input type="hidden" name="offer_id" value={o.id} />
              <label className="lbl" htmlFor="o-again">{o.status === 'open' ? 'Change your offer ($)' : 'Make another offer ($)'}</label>
              <input id="o-again" name="amount" type="number" min={1} step={0.01} inputMode="decimal" required defaultValue={priceInput(o.amount_cents)} />
              <SubmitButton className="btn" busy="Sending">Send offer</SubmitButton>
            </form>
            {o.status === 'open' || o.status === 'countered' ? (
              <form action={respondToOffer.bind(null, o.id, 'withdraw')}>
                <SubmitButton className="btn ghost" busy="Withdrawing">Withdraw my offer</SubmitButton>
              </form>
            ) : null}
          </div>
        ) : null}

        {!buying && o.status === 'countered' ? <p className="muted small">You will see here when {them} answers.</p> : null}
      </section>

      <section className="panel stack" id="messages">
        <h2>Messages</h2>
        {messages.length ? (
          <ol className="msgs">
            {messages.map((m) => (
              <li key={m.id} className={m.sender_id === userId ? 'mine' : undefined}>
                <span className="lbl">{m.sender_id === userId ? 'You' : them} · {when(m.created_at)}</span>
                <p>{m.body}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">No messages yet. Say hello, or ask about the book.</p>
        )}
        <form className="form" action={sayOnOffer.bind(null, o.id)}>
          <div className="field">
            <label htmlFor="o-body">Message to {them}</label>
            <textarea id="o-body" name="body" rows={3} maxLength={1000} required placeholder="Ask about condition, payment or shipping" />
          </div>
          <div><SubmitButton className="btn" busy="Sending">Send message</SubmitButton></div>
        </form>
        <p className="muted small">
          Only you and {them} see these messages. Neither of you sees the other&apos;s name, email or phone number unless
          you type it here. Longbox staff can read offers and messages if a problem is reported.
        </p>
      </section>
    </>
  )
}
