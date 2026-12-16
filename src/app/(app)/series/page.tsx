import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { requireUser } from '@/lib/auth'
import { savedCandidates } from '@/lib/catalog'
import { keptIssues, needsCatalog } from '@/lib/catalog-fill'
import { loadSeries, loadWishlist, wishKey } from '@/lib/collection'
import type { CatalogSeries } from '@/lib/gcd-parse'
import { ownedBySeries, pickSeries } from '@/lib/match'
import { formatRanges, fromAnotherRun, issueKey, MAX_RUN, seriesAnchor, splitVolume, titleKey, type Series } from '@/lib/series'
import { trackSeries } from '../catalog/actions'
import { checkForNewIssues, clearRun, fillMyBooks, matchMySeries, saveRun, skipSeries, unmatchCatalog, unskipSeries, wishMissing } from './actions'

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
          Your books grouped by series, with the issues you are missing. Longbox matches each series to the catalog
          when it can tell which one it is, for an exact list of every issue. Until a series is matched, Longbox checks
          between the lowest and highest issue you own, or the first and last issue you set.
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
  const [everySeries, wishes] = await Promise.all([loadSeries(supabase, userId), loadWishlist(supabase, userId)])
  // Series the member has said they are not collecting sit in their own short list at the bottom.
  const series = everySeries.filter((s) => s.collecting)
  const skipped = everySeries.filter((s) => !s.collecting && s.books.length)
  const wanted = new Set(wishes.map((w) => wishKey(w.title_key, w.issue)))
  const open = typeof query.open === 'string' ? query.open : null
  const missing = series.reduce((sum, s) => sum + s.missing.length, 0)

  // For series with no catalog match yet: the catalog series it could be, from searches Longbox already holds.
  const unmatched = series.filter((s) => !s.catalog && s.books.length)
  const [saved, declines, kept] = await Promise.all([
    savedCandidates(unmatched.map((s) => s.key)),
    supabase.from('series_match_declines').select('title_key').eq('owner_id', userId),
    keptIssues(series.flatMap((s) => (s.catalog ? [s.catalog.id] : []))),
  ])
  // Books that cannot be the matched series' issue, by year or cover price: usually another run of the same title.
  const misfits = new Map<string, number>()
  for (const s of series) {
    if (!s.catalog) continue
    const entries = kept.get(s.catalog.id)
    const odd = s.books.filter((b) => titleKey(b.title) === s.key && fromAnotherRun(b, entries?.get(issueKey(b.issue)), s.catalog)).length
    if (odd && s.books.length > 1) misfits.set(s.key, odd)
  }
  // Series Longbox has not yet tried to match: never searched, and not one whose match the member removed.
  const declined = new Set((declines.data ?? []).map((d) => d.title_key as string))
  const untried = unmatched.filter((s) => s.key.length >= 2 && !saved.has(s.key) && !declined.has(s.key))
  const owned = ownedBySeries(unmatched.flatMap((s) => s.books.map((b) => ({ ...b, year: b.year ?? null }))), issueKey)
  const suggestions = new Map<string, CatalogSeries[]>()
  for (const s of unmatched) {
    const mine = owned.get(s.key)
    if (mine && saved.has(s.key)) suggestions.set(s.key, pickSeries(saved.get(s.key)!, mine).finalists)
  }
  const count = (value: string | string[] | undefined) => (typeof value === 'string' && /^\d{1,4}$/.test(value) ? Number(value) : 0)
  const [matched, unsure, left] = [count(query.matched), count(query.unsure), count(query.left)]
  // Books in matched series the catalog could still give a year or cover price.
  const fillable = series.filter((s) => s.catalog).flatMap((s) => s.books).filter(needsCatalog).length

  if (everySeries.length === 0) {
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
      {typeof query.listed === 'string' ? (
        <p className="note good" role="status">
          {count(query.listed) === 1 ? 'Listed 1 book for sale.' : `Listed ${count(query.listed)} books for sale.`}{' '}
          <Link href="/market">See them in the Marketplace</Link>
        </p>
      ) : null}
      {typeof query.matched === 'string' ? (
        <p className="note good" role="status">
          {matched ? `Matched ${matched} series to the catalog.` : 'No new matches this time.'}
          {unsure ? ` ${unsure} could be more than one series, or are not in the catalog. Open the ones marked Choose series to pick.` : ''}
          {left ? ` ${left} still to check: press the button again.` : ''}
        </p>
      ) : null}
      {untried.length ? (
        <form className="acts" action={matchMySeries}>
          <SubmitButton className="btn small" busy="Checking the catalog. This can take a minute">
            Match my series to the catalog
          </SubmitButton>
          <span className="muted small">
            {untried.length} of your series {untried.length === 1 ? 'has' : 'have'} not been checked against the catalog yet.
            Longbox checks up to six at a time.
          </span>
        </form>
      ) : null}
      {typeof query.filed === 'string' && query.filed ? (
        <p className="note good" id="filed-note" role="status">
          Saved as <b>{query.filed.slice(0, 140)}</b>.
          {typeof query.apart === 'string' && query.apart
            ? ` Its legacy number or the year its series began shows it is a different run from your ${query.apart.slice(0, 120)}, so Longbox filed it as a series of its own.`
            : ' Longbox filed it with the run it belongs to.'}{' '}
          Not right? Open the book and edit its title.
        </p>
      ) : null}
      {typeof query.split === 'string' && count(query.split) ? (
        <p className="note good" id="split-note" role="status">
          Moved {count(query.split)} {count(query.split) === 1 ? 'book' : 'books'} to a series of their own. Longbox is matching it to the catalog now:
          if it still says unmatched in a minute, press Match my series to the catalog.
        </p>
      ) : null}
      {typeof query.filled === 'string' ? (
        <p className="note good" id="fill-note" role="status">
          {count(query.filled) ? `Filled in the year or cover price on ${count(query.filled)} ${count(query.filled) === 1 ? 'book' : 'books'} from the catalog.` : 'The catalog had nothing new for the books it looked at.'}
          {count(query.waiting) ? ` ${count(query.waiting)} still to look up: press the button again.` : ''}
        </p>
      ) : null}
      {fillable ? (
        <form className="acts" id="fill-books" action={fillMyBooks}>
          <SubmitButton className="btn ghost small" busy="Asking the catalog. This can take a minute">
            Fill in years and cover prices from the catalog
          </SubmitButton>
          <span className="muted small">
            {fillable} of your books in matched series {fillable === 1 ? 'has' : 'have'} no year or no cover price.
            Longbox looks up ten at a time and only fills in blanks.
          </span>
        </form>
      ) : null}
      <section className="series-list">
        {series.map((s) => (
          <SeriesBlock key={s.key} s={s} wanted={wanted} open={s.key === open || s.alsoFiledAs.some((t) => t.key === open)} suggestions={suggestions.get(s.key) ?? []} misfits={misfits.get(s.key) ?? 0} />
        ))}
      </section>
      {skipped.length ? (
        <section className="panel stack" id="not-collecting">
          <h2>Not collecting</h2>
          <p className="muted small">
            Series you own books from but are not trying to complete. Longbox does not count their missing issues, match
            them to the catalog, or put them in your release calendar.
          </p>
          <ul className="rows">
            {skipped.map((s) => (
              <li key={s.key}>
                <div>
                  <b>{s.title}</b>
                  <p className="muted small">
                    {[s.publisher, `${s.books.length} ${s.books.length === 1 ? 'book' : 'books'}`].filter(Boolean).join(' · ')}:{' '}
                    {s.books.slice(0, 40).map((b, i) => (
                      <span key={b.id}>{i ? ', ' : ''}<Link href={`/book/${b.id}`}>#{b.issue}</Link></span>
                    ))}
                    {s.books.length > 40 ? ' and more' : ''}
                  </p>
                </div>
                <form className="acts">
                  <Link className="btn ghost small" href={`/series/list?key=${encodeURIComponent(s.key)}`}>List {s.books.length === 1 ? 'it' : 'them'} for sale</Link>
                  <button className="btn ghost small" type="submit" formAction={unskipSeries.bind(null, s.key)}>Collect it again</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

const years = (c: { year_began: number | null; year_ended: number | null }) => (c.year_began ? `${c.year_began} to ${c.year_ended ?? 'now'}` : null)

function SeriesBlock({ s, wanted, open, suggestions, misfits }: { s: Series; wanted: Set<string>; open: boolean; suggestions: CatalogSeries[]; misfits: number }) {
  const percent = s.total ? Math.round((s.have / s.total) * 100) : 0
  const toWish = s.missing.filter((issue) => !wanted.has(wishKey(s.key, issue)))
  const ranged = s.hasGoal && s.first !== null
  const c = s.catalog
  // A title that names its run ("Iron Man (2024)") is looked for by its name and that year.
  const volume = splitVolume(s.title)
  const matchLink = `/catalog?q=${encodeURIComponent(volume.base)}${volume.year ? `&year=${volume.year}` : ''}&for=${encodeURIComponent(s.key)}&title=${encodeURIComponent(s.title)}`
  const splitLink = `/series/split?key=${encodeURIComponent(s.key)}`
  const ownTitle = s.books.filter((b) => titleKey(b.title) === s.key).length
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
        {!s.catalog && suggestions.length ? <span className="chip sale">Choose series</span> : null}
        {misfits ? <span className="chip sale">Two runs?</span> : null}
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
              {s.auto ? 'Matched automatically to' : 'Matched to'} <b>{c.name}</b>
              {[c.publisher, c.year_began ? `${c.year_began} to ${c.year_ended ?? 'now'}` : null].filter(Boolean).length
                ? ` (${[c.publisher, c.year_began ? `${c.year_began} to ${c.year_ended ?? 'now'}` : null].filter(Boolean).join(', ')})`
                : ''}
              , {c.issues.length} {c.issues.length === 1 ? 'issue' : 'issues'}.
              {ranged ? ` You are collecting #${s.first} to #${s.last}.` : ''}
              {s.alsoFiledAs.length ? (
                <span className="also-filed"> Includes your books filed as {s.alsoFiledAs.map((t) => `"${t.title}"`).join(' and ')}, which are matched to the same series.</span>
              ) : null}
              {s.auto ? (
                <>
                  {' '}Wrong series? <Link href={matchLink}>Pick another</Link>.
                </>
              ) : null}{' '}
              <a href={`https://www.comics.org/series/${c.id}/covers/`} target="_blank" rel="noopener">See the covers at comics.org</a>.
            </p>
            <form className="acts">
              <button className="btn ghost small" type="submit" formAction={checkForNewIssues.bind(null, s.key, c.id)}>Check for new issues</button>
              <button className="btn ghost small" type="submit" formAction={unmatchCatalog.bind(null, s.key)}>Remove the match</button>
            </form>
          </div>
        ) : (
          <div className="stack">
            <p className="small">
              {s.total ? (
                <span className="muted">{s.hasGoal ? 'The run you set' : 'Run worked out from what you own'}: #{s.first} to #{s.last}. </span>
              ) : null}
              {suggestions.length ? (
                <b>{suggestions.length === 1 ? 'Is this the series?' : 'Which series is this?'} Choose it for the exact list of issues.</b>
              ) : (
                <>
                  <Link href={matchLink}>Match this series to the catalog</Link>
                  <span className="muted"> for the exact list of issues.</span>
                </>
              )}
            </p>
            {suggestions.length ? (
              <form className="acts">
                {suggestions.map((option) => (
                  <button className="btn ghost small" type="submit" key={option.id} formAction={trackSeries.bind(null, option.id, s.key, s.title)}>
                    {option.name}
                    {[option.publisher, years(option)].filter(Boolean).length ? ` (${[option.publisher, years(option)].filter(Boolean).join(', ')})` : ''}
                    , {option.issue_count} {option.issue_count === 1 ? 'issue' : 'issues'}
                  </button>
                ))}
                {suggestions.map((option, index) => (
                  <a className="small" key={option.id} href={`https://www.comics.org/series/${option.id}/covers/`} target="_blank" rel="noopener">
                    Covers of {suggestions.length === 1 ? 'this one' : `choice ${index + 1}`}
                  </a>
                ))}
                <Link className="small" href={matchLink}>None of these: search the catalog</Link>
              </form>
            ) : null}
          </div>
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
            {misfits ? (
              <p className="note two-runs">
                {misfits === 1 ? 'One of these books does' : `${misfits} of these books do`} not fit this series by year or cover price.
                {' '}You may have two runs of {volume.base} filed as one. <Link href={splitLink}>Split into two runs</Link>
              </p>
            ) : null}
            <p className="lbl">You own</p>
            <div className="issues">
              {s.books.map((b) => (
                <Link className="issue" key={b.id} href={`/book/${b.id}`}>#{b.issue}</Link>
              ))}
            </div>
            <form className="acts series-tools">
              <Link className="btn ghost small" href={`/series/list?key=${encodeURIComponent(s.key)}`}>
                List {s.books.length === 1 ? 'this book' : `all ${s.books.length} books`} for sale
              </Link>
              <Link className="btn ghost small" href={`/add/run?${new URLSearchParams({ title: s.title, ...(s.books[0]?.publisher ? { publisher: s.books[0].publisher } : {}) })}`}>Add more issues</Link>
              {ownTitle > 1 ? <Link className="btn ghost small" href={splitLink}>Split into two runs</Link> : null}
              <button className="btn ghost small" type="submit" formAction={skipSeries.bind(null, s.key)}>Not collecting this series</button>
            </form>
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
