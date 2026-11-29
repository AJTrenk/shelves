import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { Cover, DefectList, Stamp } from '@/components/book-bits'
import { requireUser } from '@/lib/auth'
import { bookName, bookValue, formatGrade, gradeLabel, money, SCALE, SOURCE_LABEL, type Book } from '@/lib/books'
import { photoUrl } from '@/lib/env'
import { seriesAnchor, titleKey } from '@/lib/series'
import { removeBook, saveDetails, saveGrade, saveListing, restoreAiGrade } from './actions'

export const metadata: Metadata = { title: 'Book' }

const SAVED: Record<string, string> = {
  details: 'Details saved.',
  grade: 'Grade updated.',
  listing: 'Listing saved.',
}
const ERRORS: Record<string, string> = {
  price: 'Set an asking price of at least $1 to put the book up for sale.',
  title: 'A book needs a title.',
  grade: 'Pick a grade from the list.',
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

const dollars = (cents: number | null) => (cents ? String(Math.round(cents / 100)) : '')

async function BookDetail({ params, searchParams }: Props) {
  const [{ id }, query, { supabase, userId }] = await Promise.all([params, searchParams, requireUser()])
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()

  const { data, error } = await supabase.from('books').select('*').eq('id', id).eq('owner_id', userId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) notFound()
  const b = data as Book
  const grade = b.grade === null ? null : Number(b.grade)
  const key = titleKey(b.title)
  const value = bookValue(b)
  const listed = b.for_sale || b.for_trade
  const saved = typeof query.saved === 'string' ? SAVED[query.saved] : null
  const problem = typeof query.error === 'string' ? ERRORS[query.error] : null

  return (
    <>
      <p><Link href="/shelf">Back to my collection</Link></p>
      <section className="detail">
        <div className="detail-side">
          <Cover book={b} src={photoUrl(b.photo_front)} />
          <div className="stack">
            <Stamp grade={grade} big />
            <p className="muted small">
              {b.grade_source ? SOURCE_LABEL[b.grade_source] : 'Not graded yet. Set a grade below whenever you are ready'}
              {b.grade_low && b.grade_high ? `. Likely range ${formatGrade(b.grade_low)} to ${formatGrade(b.grade_high)}` : ''}
              {b.grade_source === 'ai' ? '. Not a certified grade.' : '.'}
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
            <p className="muted">{[b.publisher, b.year, b.note].filter(Boolean).join(' · ')}</p>
            <p className="small">
              <Link href={`/series?open=${encodeURIComponent(key)}#${seriesAnchor(key)}`}>See this series and what you are missing</Link>
            </p>
          </div>
          {problem ? <p className="note bad" role="alert">{problem}</p> : saved ? <p className="note good" role="status">{saved}</p> : null}

          <div className="kv">
            <div><span className="lbl">{value.fromPaid ? 'Value (what you paid)' : 'Value'}</span><b>{money(value.cents)}</b></div>
            <div><span className="lbl">Paid</span><b>{money(b.paid_cents)}</b></div>
            <div><span className="lbl">Gain</span><b>{money(value.cents - b.paid_cents)}</b></div>
          </div>

          {b.defects.length ? (
            <div>
              <p className="lbl" style={{ marginBottom: 4 }}>What the AI found</p>
              <DefectList defects={b.defects} />
            </div>
          ) : null}

          <form className="box" action={saveGrade.bind(null, b.id)}>
            <h3>{grade === null ? 'Grade this book' : 'Set your own grade'}</h3>
            <div className="field">
              <label htmlFor="g-grade">Grade</label>
              <select id="g-grade" name="grade" defaultValue={grade ?? ''} required>
                {grade === null ? <option value="">Choose a grade</option> : null}
                {SCALE.map((g) => <option key={g} value={g}>{formatGrade(g)} {gradeLabel(g)}</option>)}
              </select>
            </div>
            <label className="check">
              <input type="checkbox" name="certified" defaultChecked={b.grade_source === 'certified'} />
              <span>This grade is printed on a third-party grading case, such as CGC or CBCS.</span>
            </label>
            <div className="acts">
              <button className="btn" type="submit">Save grade</button>
              {b.ai_grade_id && b.grade_source !== 'ai' ? (
                <button className="btn ghost" type="submit" formAction={restoreAiGrade.bind(null, b.id)}>Go back to the AI estimate</button>
              ) : null}
            </div>
          </form>

          <form className="box" action={saveDetails.bind(null, b.id)}>
            <h3>Details</h3>
            <div className="row2">
              <div className="field"><label htmlFor="d-title">Title</label><input id="d-title" name="title" type="text" required maxLength={120} defaultValue={b.title} /></div>
              <div className="field"><label htmlFor="d-issue">Issue</label><input id="d-issue" name="issue" type="text" maxLength={12} defaultValue={b.issue} /></div>
            </div>
            <div className="row2">
              <div className="field"><label htmlFor="d-pub">Publisher</label><input id="d-pub" name="publisher" type="text" maxLength={60} defaultValue={b.publisher ?? ''} /></div>
              <div className="field"><label htmlFor="d-year">Year</label><input id="d-year" name="year" type="number" min={1900} max={2100} defaultValue={b.year ?? ''} /></div>
            </div>
            <div className="row2">
              <div className="field"><label htmlFor="d-value">Your value estimate ($)</label><input id="d-value" name="value" type="number" min={0} step={1} inputMode="decimal" placeholder="Same as what you paid" defaultValue={dollars(b.value_cents)} /></div>
              <div className="field"><label htmlFor="d-paid">What you paid ($)</label><input id="d-paid" name="paid" type="number" min={0} step={1} inputMode="decimal" defaultValue={dollars(b.paid_cents)} /></div>
            </div>
            <div className="field"><label htmlFor="d-note">Note (shown on your listing)</label><input id="d-note" name="note" type="text" maxLength={280} placeholder="First appearance, signed, variant cover" defaultValue={b.note ?? ''} /></div>
            <div><button className="btn" type="submit">Save details</button></div>
          </form>

          <form className="box" action={saveListing.bind(null, b.id)}>
            <h3>{listed ? 'Your listing' : 'Offer this book for sale or trade'}</h3>
            <p className="muted small">Optional. Leave both boxes empty to keep the book to yourself.</p>
            <label className="check">
              <input type="checkbox" name="for_sale" defaultChecked={b.for_sale} />
              <span><b>For sale</b><br /><span className="muted">Shown in the marketplace with your asking price.</span></span>
            </label>
            <div className="field">
              <label htmlFor="l-ask">Asking price ($)</label>
              <input id="l-ask" name="ask" type="number" min={1} step={1} inputMode="decimal" defaultValue={dollars(b.ask_cents ?? value.cents)} />
            </div>
            <label className="check">
              <input type="checkbox" name="for_trade" defaultChecked={b.for_trade} />
              <span><b>Open to trades</b><br /><span className="muted">Shown in the marketplace as available to swap.</span></span>
            </label>
            <p className="note">
              Listing is free. Other members see the photo, grade and asking price, never your value estimate or what
              you paid. Offers and messages are being built next.
            </p>
            <div><button className="btn" type="submit">Save listing</button></div>
          </form>

          <details>
            <summary className="muted">Remove this book</summary>
            <form className="box" style={{ marginTop: 10 }} action={removeBook.bind(null, b.id)}>
              <p>This takes {bookName(b)} out of your collection and deletes its photos. It cannot be undone.</p>
              <div><button className="btn ghost" type="submit">Remove from my collection</button></div>
            </form>
          </details>
        </div>
      </section>
    </>
  )
}
