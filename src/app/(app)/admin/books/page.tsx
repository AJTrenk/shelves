import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { day, requireAdmin, type AdminBook } from '@/lib/admin'
import { formatGrade, markLabels, money, SOURCE_LABEL, variantLabel } from '@/lib/books'
import { photoUrl } from '@/lib/env'

export const metadata: Metadata = { title: 'Admin: all books' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const PER_PAGE = 100

export default function AdminBooksPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Admin</h1>
        <nav className="toolbar" aria-label="Admin">
          <Link className="btn ghost small" href="/admin">Members</Link>
          <Link className="btn small" href="/admin/books" aria-current="page">All books</Link>
        </nav>
      </section>
      <Suspense fallback={<p className="muted">Loading books</p>}>
        <Books {...props} />
      </Suspense>
    </>
  )
}

async function Books({ searchParams }: Props) {
  const [query, { admin }] = await Promise.all([searchParams, requireAdmin()])
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 80) : ''
  const member = typeof query.member === 'string' && /^[0-9a-f-]{36}$/i.test(query.member) ? query.member : null
  const page = Math.min(Math.max(Number.parseInt(typeof query.page === 'string' ? query.page : '1', 10) || 1, 1), 10_000)

  const [books, owner] = await Promise.all([
    admin.rpc('admin_books', { p_search: q, p_owner: member, p_limit: PER_PAGE, p_offset: (page - 1) * PER_PAGE }),
    member ? admin.from('profiles').select('handle').eq('id', member).maybeSingle() : null,
  ])
  if (books.error) throw new Error(books.error.message)
  const rows = books.data as AdminBook[]
  const total = rows.length ? Number(rows[0].total) : 0
  const first = (page - 1) * PER_PAGE + 1
  const handle = owner?.data?.handle as string | undefined

  const link = (p: number) => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (member) params.set('member', member)
    if (p > 1) params.set('page', String(p))
    const s = params.toString()
    return `/admin/books${s ? `?${s}` : ''}`
  }

  return (
    <section className="panel stack" id="books">
      <h2>{handle ? `Books in ${handle}'s collection` : 'Books in every collection'}</h2>
      <form className="toolbar" action="/admin/books" role="search">
        {member ? <input type="hidden" name="member" value={member} /> : null}
        <div className="grow">
          <input type="search" name="q" defaultValue={q} maxLength={80} placeholder="Title, issue, publisher, signer or username" aria-label="Search books" />
        </div>
        <button className="btn small" type="submit">Search</button>
        {q || member ? <Link className="btn ghost small" href="/admin/books">Show all</Link> : null}
      </form>

      {rows.length ? (
        <>
          <p className="muted small" role="status">
            Showing {first.toLocaleString('en-US')} to {(first + rows.length - 1).toLocaleString('en-US')} of {total.toLocaleString('en-US')}, newest first.
          </p>
          <div className="scroll">
            <table className="data">
              <thead>
                <tr><th>Book</th><th>Publisher</th><th>Year</th><th>Grade</th><th>Listing</th><th>Photo</th><th>Member</th><th>Added</th></tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <b>{b.title} #{b.issue}</b>
                      {b.variant ? <span className="muted small"> {variantLabel(b.variant)}</span> : null}
                      {markLabels(b).map((m) => <span key={m} className="muted small"><br />{m}</span>)}
                    </td>
                    <td>{b.publisher ?? <span className="muted">None</span>}</td>
                    <td className="num">{b.year ?? ''}</td>
                    <td className="nowrap">
                      {b.grade === null || !b.grade_source ? <span className="muted">Not graded</span> : (
                        <><span className="num">{formatGrade(Number(b.grade))}</span> <span className="muted small">{SOURCE_LABEL[b.grade_source]}</span></>
                      )}
                    </td>
                    <td className="nowrap">
                      {b.for_sale && b.ask_cents ? <span className="chip sale">{money(b.ask_cents)}</span> : null}
                      {b.for_trade ? <> <span className="chip trade">Trade</span></> : null}
                      {!b.for_sale && !b.for_trade ? <span className="muted">Not listed</span> : null}
                    </td>
                    <td>{b.photo_front ? <a href={photoUrl(b.photo_front) ?? '#'} target="_blank" rel="noreferrer">View</a> : <span className="muted">None</span>}</td>
                    <td><Link href={`/admin/books?member=${b.owner_id}`}>{b.handle}</Link></td>
                    <td className="nowrap">{day(b.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > PER_PAGE ? (
            <nav className="toolbar" aria-label="Pages">
              {page > 1 ? <Link className="btn ghost small" href={link(page - 1)}>Newer</Link> : null}
              {first + rows.length - 1 < total ? <Link className="btn ghost small" href={link(page + 1)}>Older</Link> : null}
            </nav>
          ) : null}
        </>
      ) : (
        <p className="muted" role="status">{q || member ? 'No books match.' : 'No books yet.'}</p>
      )}
      <p className="muted small">
        What a member paid and their own value estimate are not shown here, because members are told nobody sees what
        they paid. Asking prices are shown: the marketplace already shows them.
      </p>
    </section>
  )
}
