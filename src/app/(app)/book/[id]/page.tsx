import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { Cover, Stamp } from '@/components/book-bits'
import { ConditionField } from '@/components/condition-picker'
import { DeleteButton } from '@/components/delete-button'
import { SubmitButton } from '@/components/submit-button'
import { requireUser } from '@/lib/auth'
import { bookName, bookPaid, bookValue, conditionOf, conditionText, markLabels, money, priceInput, variantLabel, type Book, type PriceSummary } from '@/lib/books'
import { MarksField, PublisherField, VariantField } from '@/components/book-fields'
import { PhotoTools } from '@/components/turn-photo'
import { ebayLinksEarn, ebaySoldUrl } from '@/lib/ebay'
import { photoUrl } from '@/lib/env'
import { issueKey, seriesAnchor, titleKey } from '@/lib/series'
import { addCopies, removeBook, saveDetails, saveGrade, saveListing, sellBook } from './actions'
import { characterOf, filedUnder } from '@/lib/characters'
import { Score } from '@/components/score'
import { loadRatings } from '@/lib/rating-data'
import { TIERS, ratingKey, tierLabel } from '@/lib/ratings'
import { isAdmin } from '@/lib/admin'
import { filledInWords } from '@/lib/shared-facts'

export const metadata: Metadata = { title: 'Book' }

const SAVED: Record<string, string> = {
  details: 'Details saved.',
  grade: 'Condition saved.',
  listing: 'Listing saved.',
  copies: 'Copies added. Each is its own book in your collection.',
}
const ERRORS: Record<string, string> = {
  price: 'Set an asking price of at least $1 to put the book up for sale.',
  title: 'A book needs a title.',
  grade: 'Choose the grade printed on the case, or press CGC graded again to turn it off.',
  sold: 'Enter what the book sold for, at least $1.',
  copies: 'Say how many more copies you have, from 1 to 24.',
  save: 'That change could not be saved. Try again.',
}

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default function BookPage(props: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading the book</p>}>
      <BookDetail {...props} />
    </Suspense>
  )
}

const PRICE_LABEL = { paid: 'What members paid', asking: 'Asking prices', sold: 'Sold for' }

const dollars = priceInput

async function BookDetail({ params, searchParams }: Props) {
  const [{ id }, query, { supabase, userId }] = await Promise.all([params, searchParams, requireUser()])
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()

  const { data, error } = await supabase.from('books').select('*').eq('id', id).eq('owner_id', userId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) notFound()
  const b = data as Book
  const grade = b.grade === null ? null : Number(b.grade)
  const key = titleKey(b.title)
  const paid = bookPaid(b)
  // Combined figures from members' prices for this issue. Empty until three members have one.
  const { data: priceRows, error: priceError } = await supabase.rpc('price_summary', {
    p_title_key: key,
    p_issue_key: issueKey(b.issue),
  })
  if (priceError) console.error('price_summary failed', priceError)
  const prices = (priceRows ?? []) as PriceSummary[]
  // The Longbox recommended price for this copy, when Longbox has set one.
  const { data: longbox } = await supabase.from('book_prices').select('cents, set_at').eq('book_id', b.id).maybeSingle()
  const value = bookValue({ ...b, longbox_cents: longbox?.cents })
  // Other copies of the same issue. Each copy is its own book, with its own photos, condition and price.
  const { data: copyRows } = await supabase
    .from('books')
    .select('id, grade, grade_source, variant, created_at')
    .eq('owner_id', userId)
    .eq('title_key', key)
    .eq('issue_key', issueKey(b.issue))
    .neq('id', b.id)
    .order('created_at')
    .limit(50)
  const otherCopies = (copyRows ?? []) as Pick<Book, 'id' | 'grade' | 'grade_source' | 'variant'>[]
  // The member's own rating of this comic, which every copy of the issue shares.
  const [ratings, admin] = await Promise.all([loadRatings(supabase, userId), isAdmin(userId)])
  const filledIn = filledInWords(b.catalog_filled ?? null)
  const matched = typeof query.matched === 'string' && /^\d{1,6}$/.test(query.matched) ? Number(query.matched) : 0
  const rating = ratings.find((r) => ratingKey(r) === ratingKey({ title_key: key, issue_key: issueKey(b.issue) }))
  const copyLink = `/add?${new URLSearchParams({ title: b.title, issue: b.issue, publisher: b.publisher ?? '', year: b.year ? String(b.year) : '', copy: '1' })}`
  const listed = b.for_sale || b.for_trade
  const saved = typeof query.saved === 'string' ? SAVED[query.saved] : null
  const problem = typeof query.error === 'string' ? ERRORS[query.error] : null

  return (
    <>
      <p><Link href="/shelf">Back to my collection</Link></p>
      <section className="detail">
        <div className="detail-side">
          <Cover book={b} src={photoUrl(b.photo_front)} stock={b.stock_cover} />
          <PhotoTools
            bookId={b.id}
            userId={userId}
            photos={(['front', 'back', 'spine'] as const).map((slot) => ({ slot, src: photoUrl(b[`photo_${slot}`]) }))}
          />
          <div className="stack">
            <Stamp grade={grade} source={b.grade_source} big />
            <p className="muted small" id="condition-note">
              {grade === null
                ? 'No condition set yet. Choose one below whenever you are ready.'
                : b.grade_source === 'certified'
                  ? 'The grade on the grading company\'s case.'
                  : 'The condition of this copy, as you describe it.'}
            </p>
          </div>
          {b.photo_back || b.photo_spine ? (
            <div className="thumbs">
              {b.photo_back ? <img src={photoUrl(b.photo_back)!} alt="Back cover photo" loading="lazy" /> : null}
              {b.photo_spine ? <img src={photoUrl(b.photo_spine)!} alt="Spine photo" loading="lazy" /> : null}
            </div>
          ) : null}
        </div>

        <div className="detail-main">
          <div className="stack">
            <h1>{bookName(b)}</h1>
            <p className="muted">{[b.publisher, b.year, b.variant ? variantLabel(b.variant) : null, ...markLabels(b), b.cover_price_cents ? `Cover price ${money(b.cover_price_cents)}` : null, b.note].filter(Boolean).join(' · ')}</p>
            <p className="muted small" id="kept">
              {b.box ? `Kept in ${b.box}` : 'Not in a box yet'} · Filed under {filedUnder(b)}
            </p>
            {filledIn ? (
              <p className="muted small" id="filled-in">
                Longbox filled in the {filledIn} from its comic records. If {filledIn.includes(' and ') ? 'one is wrong, change it' : 'it is wrong, change it'} under Edit details.
              </p>
            ) : null}
            <p className="small">
              <Link href={`/series?open=${encodeURIComponent(key)}#${seriesAnchor(key)}`}>See this series and what you are missing</Link>
            </p>
            <div className="acts" id="edit-links">
              <a className="btn small" href="#details">Edit details</a>
              <a className="btn ghost small" href="#photos">Change photos</a>
              <a className="btn ghost small" href="#grade">Change condition</a>
            </div>
          </div>
          {problem ? (
            <p className="note bad" role="alert">{problem}</p>
          ) : saved ? (
            <p className="note good" role="status">
              {saved}
              {query.saved === 'details' && matched ? ` ${matched === 1 ? '1 other copy of this comic was' : `${matched.toLocaleString('en-US')} other copies of this comic were`} updated to match.` : ''}
            </p>
          ) : null}

          <div className="box my-rating" id="my-rating">
            {rating ? (
              <>
                <Score score={rating.score} tier={rating.tier} big />
                <div className="stack">
                  <h3>My rating</h3>
                  <p>
                    {tierLabel(rating.tier)} · No. {rating.place.toLocaleString('en-US')} of {ratings.length.toLocaleString('en-US')} {ratings.length === 1 ? 'comic' : 'comics'} you have rated
                  </p>
                  <div className="acts">
                    <Link className="btn ghost small" href={`/ratings?rate=${b.id}`}>Rate it again</Link>
                    <Link className="small" href="/ratings#ranked">See my ranked list</Link>
                  </div>
                </div>
              </>
            ) : (
              <div className="stack" style={{ gridColumn: '1 / -1', gap: 10 }}>
                <div>
                  <h3>How did you like this one?</h3>
                  <p className="muted small">
                    Pick one, then answer a few &quot;which did you like more?&quot; questions. Longbox works out your score
                    out of 10. Only you see it.
                  </p>
                </div>
                <div className="tiers">
                  {TIERS.map((t) => (
                    <Link key={t.id} className={`choice t${t.id}`} id={`rate-${t.id}`} href={`/ratings?rate=${b.id}&tier=${t.id}`}>{t.label}</Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="box" id="copies">
            <h3>{otherCopies.length ? `You own ${otherCopies.length + 1} copies of this issue` : 'Own more than one copy?'}</h3>
            {otherCopies.length ? (
              <ul className="rows" style={{ marginTop: 0 }}>
                {otherCopies.map((c, index) => (
                  <li key={c.id}>
                    <div>
                      <Link href={`/book/${c.id}`}>{otherCopies.length === 1 ? 'Your other copy' : `Other copy ${index + 1}`}</Link>
                      <p className="muted small">
                        {[conditionText(c.grade, c.grade_source), c.variant ? variantLabel(c.variant) : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">Each copy is kept on its own, with its own photos, condition and price.</p>
            )}
            <form className="more-copies" action={addCopies.bind(null, b.id)}>
              <label className="lbl" htmlFor="c-more">How many more copies do you have?</label>
              <input id="c-more" name="more" type="number" min={1} max={24} step={1} inputMode="numeric" defaultValue={1} required />
              <SubmitButton className="btn small" busy="Adding">Add copies</SubmitButton>
            </form>
            <p className="muted small">
              Each added copy gets this book&apos;s details, cover photo and what you paid
              {b.grade_source === 'owner' ? ', and its condition' : b.grade_source ? ', but no condition: set that on each copy' : ''}.
              A signature, remark or listing stays with this copy. <Link href={copyLink}>Add a copy with its own photos and condition instead</Link>
            </p>
          </div>

          <div className="kv">
            <div><span className="lbl">{value.fromLongbox ? 'Value (Longbox price)' : value.fromCover ? 'Value (cover price)' : value.fromPaid ? 'Value (what you paid)' : 'Value (your estimate)'}</span><b>{money(value.cents)}</b></div>
            <div id="paid"><span className="lbl">{paid.fromCover ? 'Paid (cover price)' : 'Paid'}</span><b>{money(paid.cents)}</b></div>
            <div><span className="lbl">Gain</span><b>{money(value.cents - paid.cents)}</b></div>
            {longbox ? (
              <div id="longbox-price"><span className="lbl">Longbox recommended price</span><b>{money(longbox.cents)}</b></div>
            ) : null}
          </div>
          {longbox ? (
            <p className="muted small">
              The Longbox recommended price is set by Longbox for this copy. Your collection value uses it in place of
              your own estimate.
            </p>
          ) : null}

          <div className="box" id="price-data">
            <h3>Longbox price data for this issue</h3>
            {prices.length ? (
              <ul className="rows" style={{ marginTop: 0 }}>
                {prices.map((p) => (
                  <li key={p.kind}>
                    <div>
                      <b>{PRICE_LABEL[p.kind]}</b>
                      <p className="muted small">
                        {p.members} members
                        {p.low_grade !== null && p.high_grade !== null
                          ? ` · condition ${conditionOf(Number(p.low_grade)).label}${conditionOf(Number(p.high_grade)).id !== conditionOf(Number(p.low_grade)).id ? ` to ${conditionOf(Number(p.high_grade)).label}` : ''}`
                          : ''}
                      </p>
                    </div>
                    <div className="num">
                      <b>{money(p.mid_cents)}</b>
                      {p.low_cents !== null && p.high_cents !== null ? (
                        <span className="muted small"> ({money(p.low_cents)} to {money(p.high_cents)})</span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">
                Not enough yet. Figures appear here once three or more members have recorded a price for this issue.
              </p>
            )}
            <p className="muted small">
              Built from what members paid, asked and sold for regular covers, combined so no one&apos;s own prices can
              be seen. Variant covers are kept out. The
              bold figure is the middle price; the lowest and highest join it once five members have one. Conditions are
              mixed together, so treat it as a guide.
            </p>
            <div>
              <a className="btn ghost small" href={ebaySoldUrl(b.title, b.issue)} target="_blank" rel={ebayLinksEarn() ? 'noopener sponsored' : 'noopener'}>
                Check sold prices on eBay
              </a>
            </div>
            <p className="muted small">
              Opens eBay&apos;s recently sold listings for this issue in a new tab. They cover every condition, so compare
              with copies in the same condition as yours.
              {ebayLinksEarn() ? ' Longbox may earn a commission if you buy on eBay after following this link.' : ''}
            </p>
          </div>

          <form className="box" id="grade" action={saveGrade.bind(null, b.id)}>
            <h3>{grade === null ? 'What condition is it in?' : 'Change the condition'}</h3>
            <ConditionField key={`${grade}-${b.grade_source}`} id="g-condition" grade={grade} source={b.grade_source} />
            <div className="acts">
              <button className="btn" type="submit">Save condition</button>
            </div>
          </form>

          <form className="box" id="details" action={saveDetails.bind(null, b.id)}>
            <h3>Details</h3>
            <div className="row2">
              <div className="field"><label htmlFor="d-title">Title</label><input id="d-title" name="title" type="text" required maxLength={120} defaultValue={b.title} /></div>
              <div className="field"><label htmlFor="d-issue">Issue</label><input id="d-issue" name="issue" type="text" maxLength={12} defaultValue={b.issue} /></div>
            </div>
            <div className="row2">
              <div className="field"><label htmlFor="d-pub">Publisher</label><PublisherField id="d-pub" name="publisher" defaultValue={b.publisher ?? ''} /></div>
              <div className="field"><label htmlFor="d-year">Year</label><input id="d-year" name="year" type="number" min={1900} max={2100} defaultValue={b.year ?? ''} /></div>
            </div>
            <div className="row2">
              <div className="field"><label htmlFor="d-value">Your value estimate ($)</label><input id="d-value" name="value" type="number" min={0} step={0.01} inputMode="decimal" placeholder="Same as what you paid" defaultValue={dollars(b.value_cents)} /></div>
              <div className="field"><label htmlFor="d-paid">What you paid ($)</label><input id="d-paid" name="paid" type="number" min={0} step={0.01} inputMode="decimal" placeholder={b.cover_price_cents ? `Cover price, ${dollars(b.cover_price_cents)}` : '0.00'} defaultValue={dollars(b.paid_cents)} /></div>
            </div>
            <VariantField id="d-variant" name="variant" defaultValue={b.variant ?? ''} />
            <MarksField
              id="d-marks"
              defaultValue={{ signed: b.signature !== null, signedBy: b.signed_by ?? '', kind: b.signature ?? 'uncertified', remarked: b.remarked, remarkBy: b.remark_by ?? '' }}
            />
            <div className="row2">
              <div className="field">
                <label htmlFor="d-cover-price">Original cover price ($)</label>
                <input id="d-cover-price" name="cover_price" type="number" min={0} step={0.01} inputMode="decimal" placeholder="1.00" defaultValue={dollars(b.cover_price_cents)} />
              </div>
              <div className="field">
                <label htmlFor="d-bought">When you bought it</label>
                <input id="d-bought" name="bought" type="date" defaultValue={b.bought_on ?? ''} />
              </div>
            </div>
            <div className="row">
              <div className="field">
                <label htmlFor="d-box">Storage location (box)</label>
                <input id="d-box" name="box" type="text" maxLength={40} placeholder="Long box 1" defaultValue={b.box ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="d-under">Character or team</label>
                <input id="d-under" name="filed_under" type="text" maxLength={40} placeholder={characterOf(b.title)} defaultValue={b.filed_under ?? ''} />
                <span className="muted small">Left blank, Longbox files it under {characterOf(b.title)}, from the title.</span>
              </div>
            </div>
            <div className="field"><label htmlFor="d-note">Note (shown on your listing)</label><input id="d-note" name="note" type="text" maxLength={280} placeholder="First appearance, signed" defaultValue={b.note ?? ''} /></div>
            {admin ? (
              <label className="check" id="d-match-row">
                <input id="d-match" name="match" type="checkbox" value="1" defaultChecked />
                <span>
                  <b>Admin: update other members&apos; copies of this comic to match</b>
                  <br />
                  <span className="muted small">
                    A year, publisher or cover price you change is put on every other copy of this comic. Copies whose
                    own year is far from this one are taken to be another run and left alone.
                  </span>
                </span>
              </label>
            ) : (
              <p className="muted small" id="d-match-note">
                The year, publisher and cover price are the same for every copy of a comic, so Longbox uses them to
                fill in blanks on other members&apos; copies, and theirs to fill in yours. Nothing else about your
                book is shared this way.
              </p>
            )}
            <div><button className="btn" type="submit">Save details</button></div>
          </form>

          <form className="box" action={saveListing.bind(null, b.id)}>
            <h3>{listed ? 'Your listing' : 'Offer this book for sale or trade'}</h3>
            <p className="muted small">Optional. Leave both boxes empty to keep the book to yourself.</p>
            <label className="check">
              <input type="checkbox" name="for_sale" defaultChecked={b.for_sale} />
              <span><b>For sale</b><br /><span className="muted">Shown in the Marketplace with your asking price. Anyone can see it, logged in or not.</span></span>
            </label>
            <div className="field">
              <label htmlFor="l-ask">Asking price ($)</label>
              <input id="l-ask" name="ask" type="number" min={1} step={0.01} inputMode="decimal" defaultValue={dollars(b.ask_cents ?? value.cents)} />
            </div>
            <label className="check">
              <input type="checkbox" name="for_trade" defaultChecked={b.for_trade} />
              <span><b>Open to trades</b><br /><span className="muted">Shown in the Marketplace as available to swap. Anyone can see it, logged in or not.</span></span>
            </label>
            <p className="note">
              Listing is free. Anyone can see the photo, condition and asking price, never your value estimate or what
              you paid. Offers and messages are being built next.
            </p>
            <div><button className="btn" type="submit">Save listing</button></div>
          </form>

          <details>
            <summary className="muted">I sold this book</summary>
            <form className="box" style={{ marginTop: 10 }} action={sellBook.bind(null, b.id)}>
              <p>
                Record what {bookName(b)} sold for. The book and its photos then leave your collection. The price joins
                Longbox price data anonymously, unless you switched that off under Account. It cannot be undone.
              </p>
              <div className="row2">
                <div className="field"><label htmlFor="s-sold">Sold for ($)</label><input id="s-sold" name="sold" type="number" min={1} step={0.01} inputMode="decimal" required /></div>
                <div className="field"><label htmlFor="s-on">Date sold</label><input id="s-on" name="sold_on" type="date" /></div>
              </div>
              <div><button className="btn ghost" type="submit">Record the sale and remove the book</button></div>
            </form>
          </details>
        </div>
      </section>

      <section id="delete-book">
        <DeleteButton
          action={removeBook.bind(null, b.id)}
          label="Delete this book"
          question={`Delete ${bookName(b)} from your collection, with its photos? This cannot be undone.`}
        />
      </section>
    </>
  )
}
