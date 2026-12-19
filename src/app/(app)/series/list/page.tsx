import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { requireUser } from '@/lib/auth'
import { bookValue, conditionText, money, priceInput, variantLabel, type Book } from '@/lib/books'
import { loadLongboxPrices } from '@/lib/collection'
import { issueNumber, seriesAnchor, titleKey } from '@/lib/series'
import { listSeries } from '../actions'
import { allRows } from '@/lib/supabase/all-rows'

export const metadata: Metadata = { title: 'List a series for sale' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function ListSeriesPage(props: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading your books</p>}>
      <ListSeries {...props} />
    </Suspense>
  )
}

type Row = Pick<Book, 'id' | 'title' | 'issue' | 'variant' | 'grade' | 'grade_source' | 'value_cents' | 'paid_cents' | 'cover_price_cents' | 'for_sale' | 'ask_cents' | 'for_trade'>

async function ListSeries({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  const key = typeof query.key === 'string' ? query.key.slice(0, 120) : ''
  if (!key) notFound()
  const [booksQuery, longbox] = await Promise.all([
    allRows((from, to) => supabase.from('books').select('id, title, issue, variant, grade, grade_source, value_cents, paid_cents, cover_price_cents, for_sale, ask_cents, for_trade').eq('owner_id', userId).order('id').range(from, to)),
    loadLongboxPrices(supabase),
  ])
  if (booksQuery.error) throw new Error(booksQuery.error.message)
  const books = (booksQuery.data as Row[])
    .filter((b) => titleKey(b.title) === key)
    .sort((a, b) => (issueNumber(a.issue) ?? Infinity) - (issueNumber(b.issue) ?? Infinity) || a.issue.localeCompare(b.issue, undefined, { numeric: true }))
  if (!books.length) notFound()
  const title = books[0].title
  const backLink = `/series?open=${encodeURIComponent(key)}#${seriesAnchor(key)}`
  const listed = books.filter((b) => b.for_sale).length

  return (
    <section className="auth" style={{ margin: 0, maxWidth: 760 }}>
      <h1>List {title} for sale</h1>
      <form className="panel form" id="list-series" action={listSeries.bind(null, key)}>
        <p className="muted">
          Your {books.length === 1 ? 'one book' : `${books.length} books`} in this series, each with an asking price. The
          price starts at the book&apos;s value, or at its current asking price if it is already listed
          {listed ? ` (${listed} ${listed === 1 ? 'is' : 'are'})` : ''}. Change any of them, or clear a box to leave that
          book as it is. Nothing is listed until you press the button.
        </p>
        {query.error ? <p className="note bad" role="alert">Some books could not be listed. Try again.</p> : null}
        <div className="scroll">
          <table className="data">
            <thead><tr><th>Book</th><th>Condition</th><th className="r">Value</th><th>Asking price ($)</th></tr></thead>
            <tbody>
              {books.map((b) => {
                const value = bookValue({ ...b, longbox_cents: longbox.get(b.id) ?? null }).cents
                const start = b.for_sale && b.ask_cents ? b.ask_cents : value >= 100 ? value : null
                return (
                  <tr key={b.id}>
                    <td>
                      <b>{title} #{b.issue}</b>
                      {b.variant ? <span className="muted small"><br />{variantLabel(b.variant)}</span> : null}
                      {b.for_sale ? <><br /><span className="chip sale">Listed</span></> : null}
                    </td>
                    <td>{b.grade === null ? <span className="muted">Not set</span> : conditionText(b.grade, b.grade_source)}</td>
                    <td className="r num">{value ? money(value) : <span className="muted">None</span>}</td>
                    <td>
                      <input
                        name={`p_${b.id}`} type="number" min={0} step={0.01} inputMode="decimal" placeholder="Skip" className="price-in"
                        defaultValue={priceInput(start)} aria-label={`Asking price for ${title} #${b.issue}`}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <label className="check">
          <input type="checkbox" name="trade" />
          <span>Also mark these books as open to trade</span>
        </label>
        <div className="acts">
          <SubmitButton busy="Listing">{books.length === 1 ? 'List this book' : 'List these books'}</SubmitButton>
          <Link className="btn ghost" href={backLink}>Cancel</Link>
        </div>
        <p className="muted small">Asking prices under $1.00 are skipped. Listed books show in the Marketplace to other members straight away.</p>
      </form>
    </section>
  )
}
