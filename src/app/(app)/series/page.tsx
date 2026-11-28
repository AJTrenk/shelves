import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import { loadSeries, loadWishlist, wishKey } from '@/lib/collection'
import { formatRanges, MAX_RUN, seriesAnchor, type Series } from '@/lib/series'
import { clearRun, saveRun, wishMissing } from './actions'

export const metadata: Metadata = { title: 'Series' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** More missing issues than this are summarised as ranges instead of one button each. */
const BUTTON_LIMIT = 150

export default function SeriesPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Series</h1>
        <p className="muted lede-sm">
          Your books grouped by series, with the issues you are missing. Tell Longbox which run you are collecting,
          for example issues 1 to 50, and it tracks the gaps. Until you do, it checks between the lowest and highest
          issue you own.
        </p>
      </section>
      <Suspense fallback={<p className="muted">Loading your series</p>}>
        <SeriesList {...props} />
      </Suspense>
    </>
  )
}

async function SeriesList({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  const [series, wishes] = await Promise.all([loadSeries(supabase, userId), loadWishlist(supabase, userId)])
  const wanted = new Set(wishes.map((w) => wishKey(w.title_key, w.issue)))
  const open = typeof query.open === 'string' ? query.open : null
  const missing = series.reduce((sum, s) => sum + s.missing.length, 0)

  if (series.length === 0) {
    return (
      <p className="empty">
        No series yet. <Link href="/add">Add a book</Link> and its series shows up here.
      </p>
    )
  }

  return (
    <>
      <div className="tiles four">
        <div className="tile"><span className="lbl">Series</span><b>{series.length}</b></div>
        <div className="tile"><span className="lbl">Complete runs</span><b>{series.filter((s) => s.hasGoal && !s.missing.length).length}</b></div>
        <div className="tile"><span className="lbl">Missing issues</span><b>{missing.toLocaleString('en-US')}</b></div>
        <div className="tile"><span className="lbl">On your wishlist</span><b>{wishes.length}</b></div>
      </div>
      {query.error ? (
        <p className="note bad" role="alert">
          {query.error === 'run'
            ? `A run needs a first and last issue number, with the last no lower than the first and at most ${MAX_RUN.toLocaleString('en-US')} issues.`
            : 'That change could not be saved. Try again.'}
        </p>
      ) : null}
      <section className="series-list">
        {series.map((s) => (
          <SeriesBlock key={s.key} s={s} wanted={wanted} open={s.key === open} />
        ))}
      </section>
    </>
  )
}

function SeriesBlock({ s, wanted, open }: { s: Series; wanted: Set<string>; open: boolean }) {
  const percent = s.total ? Math.round((s.have / s.total) * 100) : 0
  const toWish = s.missing.filter((n) => !wanted.has(wishKey(s.key, String(n))))
  return (
    <details className="panel series" id={seriesAnchor(s.key)} open={open}>
      <summary>
        <span className="series-name">
          <b>{s.title}</b>
          <span className="muted small">
            {[s.publisher, `${s.books.length} ${s.books.length === 1 ? 'book' : 'books'}`].filter(Boolean).join(' · ')}
          </span>
        </span>
        {s.total ? (
          <span className="series-progress">
            <span className="num small">{s.have} of {s.total}</span>
            <span className="meter" role="img" aria-label={`${percent}% of the run`}><i style={{ width: `${percent}%` }} /></span>
          </span>
        ) : null}
        {s.total === 0 ? (
          <span className="chip quiet">No numbered issues</span>
        ) : s.missing.length ? (
          <span className="chip sale">{s.missing.length} missing</span>
        ) : s.hasGoal ? (
          <span className="chip ok">Complete</span>
        ) : (
          <span className="chip quiet">No gaps</span>
        )}
      </summary>

      <div className="series-body">
        {s.total ? (
          <p className="muted small">
            {s.hasGoal ? 'The run you set' : 'Run worked out from what you own'}: #{s.first} to #{s.last}.
          </p>
        ) : null}

        {s.missing.length ? (
          <form className="stack" action={wishMissing.bind(null, s.key)}>
            <p className="lbl">Missing. Choose an issue to put it on your wishlist</p>
            {s.missing.length <= BUTTON_LIMIT ? (
              <div className="issues">
                {s.missing.map((n) =>
                  wanted.has(wishKey(s.key, String(n))) ? (
                    <span className="issue wished" key={n} title="On your wishlist">#{n}</span>
                  ) : (
                    <button className="issue gap" key={n} type="submit" name="issue" value={n} aria-label={`Add issue ${n} to my wishlist`}>
                      + #{n}
                    </button>
                  ),
                )}
              </div>
            ) : (
              <p>{formatRanges(s.missing)}</p>
            )}
            {toWish.length > 1 ? (
              <div>
                <button className="btn ghost small" type="submit" name="issue" value="all">
                  Add all {Math.min(toWish.length, 500)} to my wishlist
                </button>
              </div>
            ) : null}
            {s.missing.length > toWish.length ? (
              <p className="muted small">
                Issues in gold are already on your <Link href="/wishlist">wishlist</Link>.
              </p>
            ) : null}
          </form>
        ) : null}

        {s.books.length ? (
          <div className="stack">
            <p className="lbl">You own</p>
            <div className="issues">
              {s.books.map((b) => (
                <Link className="issue" key={b.id} href={`/book/${b.id}`}>#{b.issue}</Link>
              ))}
            </div>
          </div>
        ) : null}

        <form className="run-form" action={saveRun.bind(null, s.key, s.title)}>
          <span className="lbl">The run I am collecting</span>
          <label>
            <span className="muted small">From #</span>
            <input name="first" type="number" min={0} max={99999} required defaultValue={s.first ?? 1} aria-label="First issue of the run" />
          </label>
          <label>
            <span className="muted small">to #</span>
            <input name="last" type="number" min={0} max={99999} required defaultValue={s.last ?? ''} aria-label="Last issue of the run" />
          </label>
          <button className="btn small" type="submit">Save run</button>
          {s.hasGoal ? (
            <button className="btn ghost small" type="submit" formAction={clearRun.bind(null, s.key)} formNoValidate>
              Work it out from my books
            </button>
          ) : null}
        </form>
      </div>
    </details>
  )
}
