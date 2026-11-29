import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import { loadSeries, loadWishlist, wishKey } from '@/lib/collection'
import { formatRanges, MAX_RUN, seriesAnchor, type Series } from '@/lib/series'
import { checkForNewIssues, clearRun, saveRun, unmatchCatalog, wishMissing } from './actions'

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
          Your books grouped by series, with the issues you are missing. Match a series to the catalog for an exact
          list of every issue. Until you do, Longbox checks between the lowest and highest issue you own, or the first
          and last issue you set.
        </p>
        <div>
          <Link className="btn ghost small" href="/catalog">Find a series in the catalog</Link>
        </div>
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
            : query.error === 'catalog-busy'
              ? 'The Grand Comics Database limits how often it can be asked, and that limit has been reached. Try again in a few minutes.'
              : query.error === 'catalog-down' || query.error === 'catalog-off'
                ? 'The catalog could not be checked just now. Try again later.'
                : 'That change could not be saved. Try again.'}
        </p>
      ) : query.checked ? (
        <p className="note good" role="status">
          {query.checked === 'updated' ? 'Checked the catalog and updated the list of issues.' : 'This series was already checked today.'}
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
  const toWish = s.missing.filter((issue) => !wanted.has(wishKey(s.key, issue)))
  const ranged = s.hasGoal && s.first !== null
  const c = s.catalog
  const matchLink = `/catalog?q=${encodeURIComponent(s.title)}&for=${encodeURIComponent(s.key)}&title=${encodeURIComponent(s.title)}`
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
        {c ? (
          <div className="stack">
            <p className="small">
              <span className="chip ok">Catalog</span>{' '}
              Matched to <b>{c.name}</b>
              {[c.publisher, c.year_began ? `${c.year_began} to ${c.year_ended ?? 'now'}` : null].filter(Boolean).length
                ? ` (${[c.publisher, c.year_began ? `${c.year_began} to ${c.year_ended ?? 'now'}` : null].filter(Boolean).join(', ')})`
                : ''}
              , {c.issues.length} {c.issues.length === 1 ? 'issue' : 'issues'}.
              {ranged ? ` You are collecting #${s.first} to #${s.last}.` : ''}
            </p>
            <form className="acts">
              <button className="btn ghost small" type="submit" formAction={checkForNewIssues.bind(null, s.key, c.id)}>Check for new issues</button>
              <button className="btn ghost small" type="submit" formAction={unmatchCatalog.bind(null, s.key)}>Remove the match</button>
            </form>
          </div>
        ) : (
          <p className="small">
            {s.total ? (
              <span className="muted">{s.hasGoal ? 'The run you set' : 'Run worked out from what you own'}: #{s.first} to #{s.last}. </span>
            ) : null}
            <Link href={matchLink}>Match this series to the catalog</Link>
            <span className="muted"> for the exact list of issues.</span>
          </p>
        )}

        {s.missing.length ? (
          <form className="stack" action={wishMissing.bind(null, s.key)}>
            <p className="lbl">Missing. Choose an issue to put it on your wishlist</p>
            {s.missing.length <= BUTTON_LIMIT ? (
              <div className="issues">
                {s.missing.map((issue) =>
                  wanted.has(wishKey(s.key, issue)) ? (
                    <span className="issue wished" key={issue} title="On your wishlist">#{issue}</span>
                  ) : (
                    <button className="issue gap" key={issue} type="submit" name="issue" value={issue} aria-label={`Add issue ${issue} to my wishlist`}>
                      + #{issue}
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
          <span className="lbl">{c ? 'Only collect part of this series' : 'The run I am collecting'}</span>
          <label>
            <span className="muted small">From #</span>
            <input name="first" type="number" min={0} max={99999} required defaultValue={s.first ?? (c ? '' : 1)} aria-label="First issue of the run" />
          </label>
          <label>
            <span className="muted small">to #</span>
            <input name="last" type="number" min={0} max={99999} required defaultValue={s.last ?? ''} aria-label="Last issue of the run" />
          </label>
          <button className="btn small" type="submit">Save run</button>
          {ranged ? (
            <button className="btn ghost small" type="submit" formAction={clearRun.bind(null, s.key)} formNoValidate>
              {c ? 'Collect the whole series' : 'Work it out from my books'}
            </button>
          ) : null}
        </form>
      </div>
    </details>
  )
}
