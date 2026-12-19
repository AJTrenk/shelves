import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { PublisherField } from '@/components/book-fields'
import { SubmitButton } from '@/components/submit-button'
import { requireUser } from '@/lib/auth'
import { tidyPublisher } from '@/lib/books'
import { RUN_LIMIT, seriesAnchor, titleKey } from '@/lib/series'
import { AddWays } from '@/components/add-ways'
import { addRun } from './actions'

export const metadata: Metadata = { title: 'Add a run' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function AddRunPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Add a run</h1>
        <p className="muted lede-sm">
          Several issues of one series in one go. Type the series once and say which issues you have. Each is saved as
          its own book, without photos or a condition; open any of them later to add those.
        </p>
      </section>
      <AddWays here="/add/run" />
      <Suspense fallback={<p className="muted">Loading</p>}>
        <RunForm {...props} />
      </Suspense>
    </>
  )
}

async function RunForm({ searchParams }: Props) {
  const [query] = await Promise.all([searchParams, requireUser()])
  const text = (key: string, max: number) => (typeof query[key] === 'string' ? (query[key] as string).slice(0, max) : '')
  const title = text('title', 120)
  const added = /^\d{1,3}$/.test(text('added', 3)) ? Number(text('added', 3)) : null
  const skipped = text('skipped', 300)
  const problem = text('error', 200)
  // After a save the form is ready for the next series; after a problem it keeps what was typed.
  const keep = added === null

  return (
    <section className="auth" style={{ margin: 0, maxWidth: 680 }}>
      <form className="panel form" id="add-run" action={addRun}>
        {added !== null ? (
          <p className="note good" role="status">
            {added === 0 ? `Nothing added: you already have ${skipped ? `#${skipped}` : 'those issues'} of ${title}.` : `Added ${added} ${added === 1 ? 'book' : 'books'} of ${title}.`}
            {added > 0 && skipped ? ` Left out #${skipped}, which you already have.` : ''}{' '}
            {added > 0 ? <Link href={`/series?open=${encodeURIComponent(titleKey(title))}#${seriesAnchor(titleKey(title))}`}>See the series</Link> : null}
          </p>
        ) : null}
        {problem ? (
          <p className="note bad" role="alert">
            {problem === 'title' ? 'Add the series title first.' : problem === 'save' ? 'The books could not be saved. Try again.' : problem}
          </p>
        ) : null}
        <div className="field">
          <label htmlFor="r-title">Series title</label>
          <input id="r-title" name="title" type="text" required maxLength={120} autoComplete="off" placeholder="Iron Man" defaultValue={keep ? title : ''} />
        </div>
        <div className="field">
          <label htmlFor="r-issues">Issues you have</label>
          <input id="r-issues" name="issues" type="text" required maxLength={600} autoComplete="off" inputMode="text" placeholder="1-11, 14, 20-22" defaultValue={keep ? text('issues', 600) : ''} />
          <span className="muted small">A range like 1-11, single issues with commas between them, or both. Up to {RUN_LIMIT} at a time.</span>
        </div>
        <div className="row2">
          <div className="field"><label htmlFor="r-pub">Publisher</label><PublisherField key={keep ? 'kept' : 'fresh'} id="r-pub" name="publisher" defaultValue={keep ? tidyPublisher(text('publisher', 60)) : ''} /></div>
          <div className="field"><label htmlFor="r-year">Year</label><input id="r-year" name="year" type="number" min={1900} max={2100} placeholder="2026" defaultValue={keep ? text('year', 4) : ''} /></div>
        </div>
        <div className="row2">
          <div className="field">
            <label htmlFor="r-cover-price">Original cover price, each ($)</label>
            <input id="r-cover-price" name="cover_price" type="number" min={0} step={0.01} inputMode="decimal" placeholder="4.99" defaultValue={keep ? text('cover_price', 12) : ''} />
          </div>
          <div className="field">
            <label htmlFor="r-paid">What you paid, each ($)</label>
            <input id="r-paid" name="paid" type="number" min={0} step={0.01} inputMode="decimal" placeholder="Cover price" defaultValue={keep ? text('paid', 12) : ''} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="r-bought">When you bought them</label>
          <input id="r-bought" name="bought_on" type="date" />
        </div>
        <div className="field">
          <label htmlFor="r-box">Storage location (box)</label>
          <input id="r-box" name="box" type="text" maxLength={40} placeholder="Optional, such as Long box 1" />
        </div>
        <label className="check">
          <input type="checkbox" name="extra_copies" />
          <span><b>Add issues I already have as extra copies</b><br /><span className="muted">Left unticked, an issue already in your collection is skipped.</span></span>
        </label>
        <div className="acts">
          <SubmitButton busy="Adding">Add these books</SubmitButton>
          <Link className="btn ghost" href="/shelf">Done</Link>
        </div>
        <p className="muted small">
          The year and prices apply to every issue in the list, so leave them blank for a run that spans several years.
          Leave what you paid blank and Longbox counts the cover price.
        </p>
      </form>
    </section>
  )
}
