import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { day, requireAdmin } from '@/lib/admin'
import { money, variantLabel } from '@/lib/books'
import { MatchCopies } from '@/components/match-copies'
import { findBlanksToFill } from '@/lib/share-facts'

export const metadata: Metadata = { title: 'Admin: comics' }
export const maxDuration = 30

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const PER_PAGE = 200

export default function AdminComicsPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Admin</h1>
        <nav className="toolbar" aria-label="Admin">
          <Link className="btn ghost small" href="/admin">Members</Link>
          <Link className="btn ghost small" href="/admin/books">All books</Link>
          <Link className="btn small" href="/admin/comics" aria-current="page">Comics</Link>
          <Link className="btn ghost small" href="/admin/reports">Reports</Link>
        </nav>
      </section>
      <Suspense fallback={<p className="muted">Loading comics</p>}>
        <Comics {...props} />
      </Suspense>
    </>
  )
}

type Known = {
  title: string
  issue: string
  publisher: string | null
  year: number | null
  variant: string | null
  cover_price_cents: number | null
  ever_added: number
  in_collections: number
  first_added: string
  total: number
}

async function Comics({ searchParams }: Props) {
  const [query, { admin }] = await Promise.all([searchParams, requireAdmin()])
  const q = typeof query.q === 'string' ? query.q.slice(0, 80) : ''
  const page = typeof query.page === 'string' && /^\d{1,4}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1
  const { data, error } = await admin.rpc('admin_comic_list', { p_search: q, p_limit: PER_PAGE, p_offset: (page - 1) * PER_PAGE })
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as Known[]
  // Blanks on members' books that another member's copy of the same comic could fill.
  const waiting = (await findBlanksToFill(admin).catch((problem) => (console.error('findBlanksToFill failed', problem), []))).length
  const total = rows.length ? Number(rows[0].total) : 0
  const link = (p: number) => `/admin/comics?${new URLSearchParams({ ...(q ? { q } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`

  return (
    <>
    <section className="panel stack" id="match-copies">
      <h2>Match details across members&apos; copies</h2>
      <p className="muted small lede-sm">
        The year, publisher and original cover price are the same for every copy of a comic. When a member adds or
        edits a book, Longbox fills in those blanks on other members&apos; copies of the same comic, and theirs on the
        new one. When you correct one on the All books list, the other copies follow. This button does the same for
        books that were already here: it fills blanks only, and changes nothing a member typed. Two runs filed under
        one title (years more than one apart) are never matched to each other.
      </p>
      <MatchCopies waiting={waiting} />
    </section>
    <section className="panel stack" id="comics">
      <h2>Every comic members have added</h2>
      <p className="muted small lede-sm">
        Longbox&apos;s own record of comics. Each book a member adds leaves a line here, and the line stays when the book
        is sold or deleted. It holds what the comic is, never whose it was: no member, grade, photo or price paid.
      </p>
      <form className="toolbar" action="/admin/comics">
        <div className="grow"><input type="search" name="q" defaultValue={q} placeholder="Title or publisher" aria-label="Search comics" /></div>
        <button className="btn small" type="submit">Search</button>
        {q ? <Link className="btn ghost small" href="/admin/comics">Clear</Link> : null}
      </form>
      <p className="muted small">
        {total === 0 ? 'No comics match.' : `Showing ${(page - 1) * PER_PAGE + 1} to ${(page - 1) * PER_PAGE + rows.length} of ${total.toLocaleString('en-US')} comics, by title and issue.`}
      </p>
      {rows.length ? (
        <div className="scroll">
          <table className="data">
            <thead>
              <tr><th>Comic</th><th>Publisher</th><th className="r">Year</th><th className="r">Cover price</th><th className="r">Copies ever added</th><th className="r">In collections now</th><th>First added</th></tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={`${c.title}#${c.issue}#${c.variant ?? ''}#${i}`}>
                  <td><b>{c.title} #{c.issue}</b>{c.variant ? <span className="muted small"><br />{variantLabel(c.variant)}</span> : null}</td>
                  <td>{c.publisher ?? <span className="muted">Not known</span>}</td>
                  <td className="r num">{c.year ?? <span className="muted">-</span>}</td>
                  <td className="r num">{c.cover_price_cents ? money(c.cover_price_cents) : <span className="muted">-</span>}</td>
                  <td className="r num">{Number(c.ever_added)}</td>
                  <td className="r num">{Number(c.in_collections) || <span className="muted">None</span>}</td>
                  <td className="num">{day(c.first_added)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="acts">
        {page > 1 ? <Link className="btn ghost small" href={link(page - 1)}>Previous</Link> : null}
        {page * PER_PAGE < total ? <Link className="btn ghost small" href={link(page + 1)}>Next</Link> : null}
      </div>
      <p className="muted small lede-sm">
        Titles are grouped as members typed them, so a misspelled title shows as its own comic until it is corrected on
        the All books list. A variant cover is listed apart from the regular cover. Where members gave different
        details for the same comic, the most recent is shown.
      </p>
    </section>
    </>
  )
}
