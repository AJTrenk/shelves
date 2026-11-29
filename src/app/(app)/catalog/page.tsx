import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import { searchCatalog } from '@/lib/catalog'
import type { CatalogSeries } from '@/lib/gcd-parse'
import { trackSeries } from './actions'

export const metadata: Metadata = { title: 'Catalog' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const PROBLEMS: Record<string, string> = {
  off: 'The catalog is not switched on yet. It needs the Supabase secret key to be added to the site settings.',
  busy: 'The Grand Comics Database limits how often it can be asked, and that limit has been reached. Try again in a few minutes.',
  down: 'The Grand Comics Database did not answer. Try again in a few minutes.',
  short: 'Type at least two letters of the series name.',
  gone: 'That series is no longer in the catalog. Search for it again.',
  save: 'That could not be saved. Try again.',
}

export default function CatalogPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Catalog</h1>
        <p className="muted lede-sm">
          Find a series and Longbox lists every issue in it, so you can see exactly which ones you are missing. Common
          names such as Batman match thousands of series, so add the year the series began when you know it.
        </p>
      </section>
      <Suspense fallback={<p className="muted">Searching the catalog. The first search for a series can take a few seconds.</p>}>
        <Results {...props} />
      </Suspense>
      <p className="muted small">
        Catalog data comes from the <a href="https://www.comics.org/">Grand Comics Database</a> and is licensed under{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">Creative Commons Attribution-ShareAlike 4.0</a>.
      </p>
    </>
  )
}

const one = (value: string | string[] | undefined, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

async function Results({ searchParams }: Props) {
  const [query] = await Promise.all([searchParams, requireUser()])
  const q = one(query.q, 80)
  const yearText = one(query.year, 4)
  const year = /^\d{4}$/.test(yearText) ? Number(yearText) : null
  // Set when the member came from one of their own series to match it.
  const forKey = one(query.for, 120)
  const forTitle = one(query.title, 120)
  const result = q ? await searchCatalog(q, year) : null
  const problem = result && !result.ok ? PROBLEMS[result.reason] : PROBLEMS[one(query.error, 10)]

  return (
    <>
      <form className="panel toolbar" method="get" action="/catalog">
        {forKey ? <input type="hidden" name="for" value={forKey} /> : null}
        {forTitle ? <input type="hidden" name="title" value={forTitle} /> : null}
        <div className="field grow">
          <label htmlFor="c-q">Series name</label>
          <input id="c-q" name="q" type="search" required minLength={2} maxLength={80} defaultValue={q} placeholder="Daredevil" />
        </div>
        <div className="field">
          <label htmlFor="c-year">Year it began</label>
          <input id="c-year" name="year" type="number" min={1800} max={2200} defaultValue={yearText} placeholder="Optional" style={{ width: 130 }} />
        </div>
        <button className="btn key" type="submit" style={{ alignSelf: 'end' }}>Search</button>
      </form>

      {forTitle ? (
        <p className="note">
          Choose the series that matches your <b>{forTitle}</b> books. <Link href="/series">Back to my series</Link>
        </p>
      ) : null}
      {problem ? <p className="note bad" role="alert">{problem}</p> : null}

      {result?.ok ? (
        <div className="panel">
          <h2>
            {result.series.length === 0
              ? 'No series found'
              : result.total > result.series.length
                ? `${result.total.toLocaleString('en-US')} series match. Showing the best ${result.series.length}`
                : `${result.series.length} ${result.series.length === 1 ? 'series' : 'series found'}`}
          </h2>
          {result.total > result.series.length ? (
            <p className="muted small" style={{ marginTop: 6 }}>
              Not here? Add the year the series began, or type more of its name.
            </p>
          ) : null}
          {result.series.length === 0 ? (
            <p className="muted" style={{ marginTop: 10 }}>Check the spelling, or try fewer words.</p>
          ) : (
            <ul className="rows">
              {result.series.map((s) => (
                <li key={s.id}>
                  <div>
                    <b>{s.name}</b>
                    <p className="muted small">
                      {describe(s)} ·{' '}
                      <a href={`https://www.comics.org/series/${s.id}/covers/`} target="_blank" rel="noopener">See the covers at comics.org</a>
                    </p>
                  </div>
                  <form action={trackSeries.bind(null, s.id, forKey, forTitle)}>
                    <button className="btn small" type="submit">{forTitle ? 'This is the one' : 'Track this series'}</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </>
  )
}

function describe(s: CatalogSeries) {
  const years = s.year_began ? `${s.year_began} to ${s.year_ended ?? 'now'}` : null
  const issues = s.issue_count ? `${s.issue_count} ${s.issue_count === 1 ? 'issue' : 'issues'}` : 'no numbered issues'
  const place = s.language && s.language !== 'en' ? `language: ${s.language}` : s.country && s.country !== 'us' ? `country: ${s.country}` : null
  return [s.publisher, years, issues, s.format, place].filter(Boolean).join(' · ')
}
