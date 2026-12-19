import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { TickGroup } from '@/components/tick-group'
import { day } from '@/lib/admin'
import { requireUser } from '@/lib/auth'
import { money, variantLabel } from '@/lib/books'
import { keptIssues } from '@/lib/catalog-fill'
import { fromAnotherRun, issueKey, issueNumber, seriesAnchor, splitVolume, titleKey, withVolume } from '@/lib/series'
import { splitSeries } from '../actions'
import { allRows } from '@/lib/supabase/all-rows'

export const metadata: Metadata = { title: 'Split a series into two runs' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function SplitSeriesPage(props: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading your books</p>}>
      <SplitSeries {...props} />
    </Suspense>
  )
}

type Row = { id: string; title: string; issue: string; variant: string | null; year: number | null; cover_price_cents: number | null; created_at: string; catalog_filled: string[] | null; legacy_number: number | null }

const ERRORS: Record<string, string> = {
  year: 'Enter the year the other run began, as four digits.',
  none: 'Tick the books that belong to the other run.',
  all: 'Leave at least one book in this series. To rename the whole series, edit the title on its books instead.',
  same: 'These books are already filed under that year.',
  save: 'The books could not be moved. Try again.',
}

async function SplitSeries({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  const key = typeof query.key === 'string' ? query.key.slice(0, 120) : ''
  if (!key) notFound()
  const [booksQuery, runQuery] = await Promise.all([
    allRows((from, to) => supabase.from('books').select('id, title, issue, variant, year, cover_price_cents, created_at, catalog_filled, legacy_number').eq('owner_id', userId).order('id').range(from, to)),
    supabase.from('series_runs').select('catalog_series_id, catalog:catalog_series(year_began, year_ended, name)').eq('owner_id', userId).eq('title_key', key).maybeSingle(),
  ])
  if (booksQuery.error) throw new Error(booksQuery.error.message)
  const books = (booksQuery.data as Row[])
    .filter((b) => titleKey(b.title) === key)
    .sort((a, b) => (issueNumber(a.issue) ?? Infinity) - (issueNumber(b.issue) ?? Infinity) || a.issue.localeCompare(b.issue, undefined, { numeric: true }) || a.created_at.localeCompare(b.created_at))
  if (books.length < 2) notFound()
  const title = books[0].title
  const base = splitVolume(title).base
  const seriesId = (runQuery.data?.catalog_series_id as number | null | undefined) ?? null
  const catalog = (runQuery.data?.catalog ?? null) as unknown as { year_began: number | null; year_ended: number | null; name: string } | null
  const entries = seriesId ? (await keptIssues([seriesId])).get(seriesId) : undefined
  // Books whose own year or cover price does not fit the series this title is matched to: ticked to start with.
  const odd = new Set(books.filter((b) => fromAnotherRun(b, entries?.get(issueKey(b.issue)), catalog)).map((b) => b.id))
  // The days the books were added, newest first: a second run is usually the batch added last.
  const days = [...new Set([...books].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((b) => day(b.created_at)!))]
  const oddYears = books.filter((b) => odd.has(b.id) && b.year).map((b) => b.year!)
  const guess = oddYears.length ? Math.min(...oddYears) : null
  const backLink = `/series?open=${encodeURIComponent(key)}#${seriesAnchor(key)}`
  const error = typeof query.error === 'string' ? ERRORS[query.error] : null

  return (
    <section className="auth" style={{ margin: 0, maxWidth: 760 }}>
      <h1>Split {title} into two runs</h1>
      <form className="panel form" id="split-series" action={splitSeries.bind(null, key)}>
        <p className="muted">
          Longbox keeps books with the same title in one series. When they are really two runs of that title, tick the
          books that belong to the other run and enter the year that run began. Longbox adds the year to their title,
          for example <b>{withVolume(base, guess ?? 2024)}</b>, so they become a series of their own with its own
          missing issues. The books you leave unticked stay as they are.
        </p>
        {catalog ? (
          <p className="small">
            This series is matched to <b>{catalog.name}</b>
            {catalog.year_began ? ` (${catalog.year_began} to ${catalog.year_ended ?? 'now'})` : ''}.
            {odd.size ? ` ${odd.size} of your books ${odd.size === 1 ? 'does' : 'do'} not fit it by year or cover price, and ${odd.size === 1 ? 'is' : 'are'} ticked to start with. Check the rest: a book with no year cannot be told apart.` : ''}
          </p>
        ) : null}
        {error ? <p className="note bad" role="alert">{error}</p> : null}
        {days.length > 1 ? (
          <div className="acts" id="split-days">
            <span className="muted small">Tick every book added on</span>
            {days.map((d) => (
              <TickGroup key={d} group={d}>{d} ({books.filter((b) => day(b.created_at) === d).length})</TickGroup>
            ))}
          </div>
        ) : null}
        <div className="scroll">
          <table className="data">
            <thead><tr><th>Other run</th><th>Book</th><th>Year</th><th className="r">Cover price</th><th>Added</th></tr></thead>
            <tbody>
              {books.map((b) => (
                <tr key={b.id}>
                  <td>
                    <input type="checkbox" name="book" value={b.id} defaultChecked={odd.has(b.id)} data-group={day(b.created_at)} aria-label={`${title} #${b.issue}, added ${day(b.created_at)}, belongs to the other run`} style={{ width: 18, height: 18 }} />
                  </td>
                  <td>
                    <Link href={`/book/${b.id}`}><b>#{b.issue}</b></Link>
                    {b.variant ? <span className="muted small"><br />{variantLabel(b.variant)}</span> : null}
                    {odd.has(b.id) ? <><br /><span className="chip sale">Does not fit</span></> : null}
                  </td>
                  <td className="num">{b.year ?? <span className="muted">None</span>}</td>
                  <td className="r num">{b.cover_price_cents != null ? money(b.cover_price_cents) : <span className="muted">None</span>}</td>
                  <td className="small">{day(b.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="field" style={{ maxWidth: 260 }}>
          <label htmlFor="split-year">Year the other run began</label>
          <input id="split-year" name="year" type="number" min={1900} max={new Date().getFullYear() + 1} required defaultValue={guess ?? ''} placeholder="2024" />
        </div>
        <div className="acts">
          <SubmitButton busy="Moving the books">Move the ticked books to their own series</SubmitButton>
          <Link className="btn ghost" href={backLink}>Cancel</Link>
        </div>
        <p className="muted small">
          On the books you move, a year, cover price or stock cover that Longbox filled in from this series&apos; catalog
          entry is cleared, and filled in again from the other run once it is matched. Nothing else about the books
          changes. To undo, edit the title on a book.
        </p>
      </form>
    </section>
  )
}
