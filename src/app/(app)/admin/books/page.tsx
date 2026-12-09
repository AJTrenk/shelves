import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { day, requireAdmin, type AdminBook } from '@/lib/admin'
import { formatGrade, markLabels, money, priceInput, SOURCE_LABEL, variantLabel } from '@/lib/books'
import { ebaySoldUrl } from '@/lib/ebay'
import { photoUrl } from '@/lib/env'
import { priceChartingUrl } from '@/lib/pricecharting'
import { deleteBook, setLongboxPrice } from './actions'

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
          <Link className="btn ghost small" href="/admin/comics">Comics</Link>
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
  const unpriced = query.unpriced === '1'
  const duplicates = query.duplicates === '1'
  // A book waiting for the admin to confirm its deletion.
  const removing = typeof query.remove === 'string' && /^[0-9a-f-]{36}$/i.test(query.remove) ? query.remove : null
  const deleted = typeof query.deleted === 'string' ? query.deleted.slice(0, 140) : null
  const edited = typeof query.edited === 'string' ? query.edited.slice(0, 140) : null
  const page = Math.min(Math.max(Number.parseInt(typeof query.page === 'string' ? query.page : '1', 10) || 1, 1), 10_000)
  const justPriced = typeof query.priced === 'string' ? query.priced : null

  const [books, owner] = await Promise.all([
    admin.rpc('admin_book_list', { p_search: q, p_owner: member, p_limit: PER_PAGE, p_offset: (page - 1) * PER_PAGE, p_unpriced: unpriced, p_duplicates: duplicates }),
    member ? admin.from('profiles').select('handle').eq('id', member).maybeSingle() : null,
  ])
  if (books.error) throw new Error(books.error.message)
  const rows = books.data as AdminBook[]
  // The cover price of each book shown, which stands in for a purchase price the member did not give.
  const covers = new Map<string, number>()
  if (rows.length) {
    const { data: priced } = await admin.from('books').select('id, cover_price_cents').in('id', rows.map((b) => b.id)).not('cover_price_cents', 'is', null)
    for (const p of (priced ?? []) as { id: string; cover_price_cents: number }[]) covers.set(p.id, p.cover_price_cents)
  }
  const total = rows.length ? Number(rows[0].total) : 0
  const first = (page - 1) * PER_PAGE + 1
  const handle = owner?.data?.handle as string | undefined
  const doomed = removing ? rows.find((b) => b.id === removing) : undefined

  // The address of this list, optionally with one thing changed. Saving a price comes back to it.
  const link = (change: { page?: number; unpriced?: boolean; duplicates?: boolean; remove?: string } = {}) => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (member) params.set('member', member)
    if (change.unpriced ?? unpriced) params.set('unpriced', '1')
    if (change.duplicates ?? duplicates) params.set('duplicates', '1')
    const p = change.page ?? (change.unpriced === undefined && change.duplicates === undefined ? page : 1)
    if (p > 1) params.set('page', String(p))
    if (change.remove) params.set('remove', change.remove)
    const s = params.toString()
    return `/admin/books${s ? `?${s}` : ''}`
  }

  return (
    <section className="panel stack" id="books">
      <h2>{handle ? `Books in ${handle}'s collection` : 'Books in every collection'}</h2>
      <form className="toolbar" action="/admin/books" role="search">
        {member ? <input type="hidden" name="member" value={member} /> : null}
        {unpriced ? <input type="hidden" name="unpriced" value="1" /> : null}
        {duplicates ? <input type="hidden" name="duplicates" value="1" /> : null}
        <div className="grow">
          <input type="search" name="q" defaultValue={q} maxLength={80} placeholder="Title, issue, publisher, signer or username" aria-label="Search books" />
        </div>
        <button className="btn small" type="submit">Search</button>
        <Link className="btn ghost small" href={link({ unpriced: !unpriced })} aria-pressed={unpriced}>
          {unpriced ? 'Show priced books too' : 'Only books with no Longbox price'}
        </Link>
        <Link className="btn ghost small" href={link({ duplicates: !duplicates })} aria-pressed={duplicates}>
          {duplicates ? 'Show every book' : 'Only possible duplicates'}
        </Link>
        {q || member || unpriced || duplicates ? <Link className="btn ghost small" href="/admin/books">Show all</Link> : null}
      </form>

      {query.error === 'price' ? <p className="note bad" role="alert">That price could not be saved. Try again.</p> : null}
      {query.error === 'delete' ? <p className="note bad" role="alert">That book could not be deleted. It may already be gone.</p> : null}
      {deleted ? <p className="note good" role="status">Deleted {deleted}.</p> : null}
      {edited ? <p className="note good" role="status">Saved your changes to {edited}.</p> : null}
      {query.error === 'edit' ? <p className="note bad" role="alert">That book could not be opened for editing.</p> : null}
      {doomed ? (
        <form className="box" id="confirm-delete" action={deleteBook.bind(null, doomed.id)}>
          <h3>Delete {doomed.title} #{doomed.issue} from {doomed.handle}&apos;s collection?</h3>
          <p className="muted small">
            This removes the book, its photos and its prices for good. It cannot be undone, and {doomed.handle} is not told.
            {doomed.copies > 1 ? ` They have ${doomed.copies} copies of this issue; only this one is deleted.` : ''}
          </p>
          <input type="hidden" name="back" value={link()} />
          <div className="acts">
            <SubmitButton className="btn danger" busy="Deleting">Yes, delete it</SubmitButton>
            <Link className="btn ghost" href={link()}>Keep it</Link>
          </div>
        </form>
      ) : removing ? (
        <p className="note bad" role="alert">That book is not in this list any more.</p>
      ) : null}
      {justPriced ? <p className="note good" role="status">Longbox price saved. The member sees it on that book&apos;s page.</p> : null}

      {rows.length ? (
        <>
          <p className="muted small" id="count">
            Showing {first.toLocaleString('en-US')} to {(first + rows.length - 1).toLocaleString('en-US')} of {total.toLocaleString('en-US')}, newest first.
          </p>
          <div className="scroll">
            <table className="data">
              <thead>
                <tr>
                  <th>Book</th><th>Grade</th><th className="r">Paid</th><th className="r">Member&apos;s value</th>
                  <th>Longbox price ($)</th><th>Listing</th><th>Member</th><th>Added</th><th aria-label="Edit or delete" />
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <b>{b.title} #{b.issue}</b>
                      {b.publisher || b.year ? <span className="muted small"><br />{[b.publisher, b.year].filter(Boolean).join(' · ')}</span> : null}
                      {b.variant ? <span className="muted small"><br />{variantLabel(b.variant)}</span> : null}
                      {markLabels(b).map((m) => <span key={m} className="muted small"><br />{m}</span>)}
                      {b.photo_front ? <span className="small"><br /><a href={photoUrl(b.photo_front) ?? '#'} target="_blank" rel="noreferrer">View photo</a></span> : null}
                      {b.copies > 1 ? (
                        <><br /><Link className="chip sale" href={`/admin/books?member=${b.owner_id}&q=${encodeURIComponent(`${b.title} #${b.issue}`)}`}>Duplicate? {b.copies} copies</Link></>
                      ) : null}
                    </td>
                    <td className="nowrap">
                      {b.grade === null || !b.grade_source ? <span className="muted">Not graded</span> : (
                        <><span className="num">{formatGrade(Number(b.grade))}</span> <span className="muted small">{SOURCE_LABEL[b.grade_source]}</span></>
                      )}
                    </td>
                    <td className="r num nowrap">
                      {b.paid_cents > 0 ? money(b.paid_cents) : covers.has(b.id) ? <>{money(covers.get(b.id)!)}<span className="muted small"><br />cover price</span></> : <span className="muted">None</span>}
                      {b.bought_on ? <span className="muted small"><br />{day(`${b.bought_on}T12:00:00Z`)}</span> : null}
                    </td>
                    <td className="r num nowrap">{b.value_cents > 0 ? money(b.value_cents) : <span className="muted">Not set</span>}</td>
                    <td>
                      {/* Keyed by the saved price, so the box shows the new figure after a save. */}
                      <form className="priceform" key={`${b.id}:${b.longbox_cents ?? ''}`} action={setLongboxPrice.bind(null, b.id)}>
                        <input type="hidden" name="back" value={link()} />
                        <input
                          name="price" type="number" min={0} step={0.01} inputMode="decimal" placeholder="Not set"
                          defaultValue={priceInput(b.longbox_cents)} aria-label={`Longbox recommended price for ${b.title} #${b.issue}, ${b.handle}'s copy`}
                        />
                        <SubmitButton className="btn small" busy="Saving">Save</SubmitButton>
                      </form>
                      <span className="small">
                        Look it up: <a href={priceChartingUrl(b.title, b.issue)} target="_blank" rel="noreferrer">PriceCharting</a>{' · '}
                        <a href={ebaySoldUrl(b.title, b.issue)} target="_blank" rel="noreferrer">eBay sold</a>
                      </span>
                    </td>
                    <td className="nowrap">
                      {b.for_sale && b.ask_cents ? <span className="chip sale">{money(b.ask_cents)}</span> : null}
                      {b.for_trade ? <> <span className="chip trade">Trade</span></> : null}
                      {!b.for_sale && !b.for_trade ? <span className="muted">Not listed</span> : null}
                    </td>
                    <td><Link href={`/admin/books?member=${b.owner_id}`}>{b.handle}</Link></td>
                    <td className="nowrap">{day(b.created_at)}</td>
                    <td className="nowrap">
                      <Link className="btn ghost small" href={`/admin/books/${b.id}?back=${encodeURIComponent(link())}`} aria-label={`Edit ${b.title} #${b.issue}, ${b.handle}'s copy`}>Edit</Link>{' '}
                      <Link className="btn ghost small" href={`${link({ remove: b.id })}#confirm-delete`} aria-label={`Delete ${b.title} #${b.issue} from ${b.handle}'s collection`}>Delete</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > PER_PAGE ? (
            <nav className="toolbar" aria-label="Pages">
              {page > 1 ? <Link className="btn ghost small" href={link({ page: page - 1 })}>Newer</Link> : null}
              {first + rows.length - 1 < total ? <Link className="btn ghost small" href={link({ page: page + 1 })}>Older</Link> : null}
            </nav>
          ) : null}
        </>
      ) : (
        <p className="muted" id="count">{duplicates && !q && !member && !unpriced ? 'No possible duplicates.' : unpriced && !q && !member && !duplicates ? 'Every book has a Longbox price.' : q || member || unpriced || duplicates ? 'No books match.' : 'No books yet.'}</p>
      )}
      <p className="muted small">
        &quot;Duplicate?&quot; marks a book the member has more than once with the same title, issue and
        variant. It may be a real second copy or the same book entered twice: click the mark to see them side by
        side, then delete the one that should not be there. Longbox price is the Longbox recommended price for that one copy. Type a figure and press Save; the member then
        sees it on the book&apos;s page, and it becomes that book&apos;s value in their collection total. Clear the box and
        save to take it away. Paid is what the member said they paid,
        with the date they bought it where they gave one; where they gave none it shows the original cover price, and their value is their own estimate. Other members never
        see what a member paid or their value: keep them to yourself.
      </p>
    </section>
  )
}
