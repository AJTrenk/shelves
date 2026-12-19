import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { Suspense } from 'react'
import { Cover, Stamp } from '@/components/book-bits'
import { PublicHeader } from '@/components/public-header'
import { bookName, conditionText, formatGrade, markLabels, money, variantLabel, type Listing } from '@/lib/books'
import { photoUrl } from '@/lib/env'
import { SITE_URL } from '@/lib/site'
import { createClient } from '@/lib/supabase/server'
import { SiteFooter } from '@/components/legal'

// One listing, as anyone can see it with no login. Offers and messages need an account.

type Props = { params: Promise<{ id: string }> }
type Full = Omit<Listing, 'owner_id'> & { grade_low: number | null; grade_high: number | null }

const COLUMNS = 'id, seller, title, issue, publisher, variant, signature, signed_by, remarked, remark_by, year, note, grade, grade_source, grade_low, grade_high, ask_cents, for_trade, photo_front, stock_cover'

async function load(id: string): Promise<Full | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  // Read for each visit, never ahead of time: a listing can be repriced or taken down at any moment.
  await connection()
  const supabase = await createClient()
  const { data } = await supabase.from('listings').select(COLUMNS).eq('id', id).maybeSingle()
  return (data as Full | null) ?? null
}

const gradeText = (l: Full) => (l.grade === null ? 'condition not set' : l.grade_source === 'certified' ? `graded ${formatGrade(Number(l.grade))}` : `${conditionText(l.grade, l.grade_source).toLowerCase()} condition`)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const l = await load(id)
  if (!l) return { title: 'Listing taken down', robots: { index: false, follow: true } }
  const price = l.ask_cents ? `for sale at ${money(l.ask_cents)}` : 'open to trades'
  const description = `${bookName(l)}${l.publisher ? ` (${l.publisher}${l.year ? `, ${l.year}` : ''})` : ''}, ${gradeText(l)}, ${price} on Longbox from collector ${l.seller}.`
  const photo = photoUrl(l.photo_front)
  return {
    title: `${bookName(l)} ${l.ask_cents ? `for sale, ${money(l.ask_cents)}` : 'for trade'}`,
    description,
    alternates: { canonical: `/marketplace/${l.id}` },
    openGraph: { type: 'website', siteName: 'Longbox', title: `${bookName(l)} on Longbox`, description, url: `/marketplace/${l.id}`, images: photo ? [{ url: photo, alt: `Photo of ${bookName(l)}` }] : [{ url: '/brand/longbox-logo-tagline.png', alt: 'Longbox' }] },
  }
}

export default function PublicListingPage(props: Props) {
  return (
    <>
      <PublicHeader />
      <main className="wrap">
        <Suspense fallback={<p className="muted">Loading the listing</p>}>
          <ListingView {...props} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  )
}

async function ListingView({ params }: Props) {
  const { id } = await params
  const l = await load(id)
  if (!l) {
    return (
      <section className="stack">
        <h1>Listing taken down</h1>
        <p className="muted">This book is no longer listed. It may have been sold, or the member took it off sale.</p>
        <div><Link className="btn" href="/marketplace">See what is listed now</Link></div>
      </section>
    )
  }
  const grade = l.grade === null ? null : Number(l.grade)
  const facts = [l.publisher, l.year, l.variant ? variantLabel(l.variant) : null, ...markLabels(l)].filter(Boolean).join(' · ')
  const photo = photoUrl(l.photo_front)
  // What search engines read to show the price beside the result.
  const product = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: bookName(l),
    category: 'Comic book',
    ...(l.publisher ? { brand: { '@type': 'Brand', name: l.publisher } } : {}),
    ...(photo ? { image: photo } : {}),
    description: `${bookName(l)}, ${gradeText(l)}, listed by collector ${l.seller} on Longbox.`,
    ...(l.ask_cents ? { offers: { '@type': 'Offer', price: (l.ask_cents / 100).toFixed(2), priceCurrency: 'USD', availability: 'https://schema.org/InStock', itemCondition: 'https://schema.org/UsedCondition', url: `${SITE_URL}/marketplace/${l.id}` } } : {}),
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(product).replace(/</g, '\\u003c') }} />
      <p className="small"><Link href="/marketplace">Back to the Marketplace</Link></p>
      <section className="detail" id="public-listing">
        <div className="detail-side">
          <Cover book={l} src={photo} stock={l.stock_cover} />
          {!l.photo_front ? (
            <p className="note">
              {l.stock_cover ? 'This is a stock picture of the issue, not this copy.' : 'There is no photo of this copy.'} Ask {l.seller} for photos before you agree a price.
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
          </div>
          <div className="box" id="join-to-offer">
            <h3>Want this book?</h3>
            <p className="muted">
              Make an offer and message {l.seller} from inside Longbox. It is free to join, and no email or phone number is shared.
              Longbox does not handle the payment: you and the seller arrange it between you.
            </p>
            <div className="acts">
              <Link className="btn key" href="/login?mode=signup">Sign up free to make an offer</Link>
              <Link className="btn ghost" href="/login">Log in</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
