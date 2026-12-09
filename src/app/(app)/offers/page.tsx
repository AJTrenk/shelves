import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import { handlesOf, isNewTo, loadOffers, offerLine, waitsOn, type Offer } from '@/lib/offers'

export const metadata: Metadata = { title: 'Offers' }

export default function OffersPage() {
  return (
    <>
      <section className="stack">
        <h1>Offers</h1>
        <p className="muted lede-sm">
          Offers on the books you have listed, and offers you have made on other members&apos; books. Each has its own
          messages, so you can agree a price and sort out payment and shipping. Longbox does not handle the money.
        </p>
      </section>
      <Suspense fallback={<p className="muted">Loading your offers</p>}>
        <Inbox />
      </Suspense>
    </>
  )
}

async function Inbox() {
  const { supabase, userId } = await requireUser()
  const offers = await loadOffers(supabase, userId)
  const names = await handlesOf(supabase, offers.flatMap((o) => [o.buyer_id, o.seller_id]))
  const selling = offers.filter((o) => o.seller_id === userId)
  const buying = offers.filter((o) => o.buyer_id === userId)

  const list = (rows: Offer[], id: string, title: string, none: React.ReactNode) => (
    <section className="panel stack" id={id}>
      <h2>{title}</h2>
      {rows.length ? (
        <ul className="rows" style={{ marginTop: 0 }}>
          {rows.map((o) => {
            const them = names.get(o.buyer_id === userId ? o.seller_id : o.buyer_id) ?? 'a member'
            const fresh = isNewTo(o, userId)
            return (
              <li key={o.id}>
                <div>
                  <b>{o.title} #{o.issue}</b>{' '}
                  {fresh ? <span className="chip sale">New</span> : waitsOn(o, userId) ? <span className="chip trade">Your move</span> : o.status === 'accepted' ? <span className="chip ok">Agreed</span> : null}
                  <br />
                  <span className={fresh ? 'small' : 'muted small'}>{offerLine(o, userId, them)}</span>
                </div>
                <Link className={fresh || waitsOn(o, userId) ? 'btn small' : 'btn ghost small'} href={`/offers/${o.id}`}>Open</Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="muted">{none}</p>
      )}
    </section>
  )

  return (
    <>
      {list(selling, 'offers-received', 'On your books', <>Nobody has made an offer on one of your listings yet. <Link href="/market">See your listings</Link></>)}
      {list(buying, 'offers-made', 'Offers you made', <>You have not made an offer yet. Open a listing in the <Link href="/market">Marketplace</Link> and press Send offer.</>)}
    </>
  )
}
