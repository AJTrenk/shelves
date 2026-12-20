import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { PriceRefs } from '@/components/price-refs'
import { SubmitButton } from '@/components/submit-button'
import { day, requireAdmin, type AdminBook } from '@/lib/admin'
import { conditionText, formatGrade, markLabels, money, priceInput, variantLabel } from '@/lib/books'
import { ebaySoldUrl } from '@/lib/ebay'
import { photoUrl } from '@/lib/env'
import { priceChartingUrl } from '@/lib/pricecharting'
import { priceChartingToken } from '@/lib/pricecharting-api'
import { figuresFor, type PcPrices } from '@/lib/pricecharting-match'
import { deleteBook, setLongboxPrice } from './actions'

export const metadata: Metadata = { title: 'Admin: all books' }

// A round of PriceCharting look-ups runs for up to half a minute.
export const maxDuration = 60

/** What PriceCharting had for one issue. For the admin's eyes only. */
type PriceRef = { ref_key: string; status: 'found' | 'unsure' | 'none'; product_name: string | null; prices: PcPrices; fetched_at: string }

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
          <Link className="btn ghost small" href="/admin/reports">Reports</Link>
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
  const matched = typeof query.matched === 'string' && /^\d{1,6}$/.test(query.matched) ? Number(query.matched) : 0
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
  // The PriceCharting figure for each book shown, where its issue has been looked up.
  const refOf = new Map<string, PriceRef>()
  const pc = priceChartingToken().state
  const [todo, kept] = await Promise.all([
    pc === 'on' ? admin.rpc('price_ref_todo', { p_limit: 1 }) : null,
    admin.from('price_refs').select('ref_key', { count: 'exact', head: true }),
  ])
  const waiting = todo?.data?.length ? Number((todo.data as { waiting: number }[])[0].waiting) : 0
  const saved = kept.count ?? 0
  if (rows.length) {
    const { data: more } = await admin.from('books').select('id, cover_price_cents, title_key, issue_key').in('id', rows.map((b) => b.id))
    const keyOf = new Map<string, string>()
    for (const p of (more ?? []) as { id: string; cover_price_cents: number | null; title_key: string | null; issue_key: string | null }[]) {
      if (p.cover_price_cents != null) covers.set(p.id, p.cover_price_cents)
      const b = rows.find((r) => r.id === p.id)
      // The same key the database builds in price_ref_todo.
      if (b) keyOf.set(p.id, `${p.title_key ?? b.title.toLowerCase()}|${p.issue_key ?? b.issue.toLowerCase()}|${b.year ?? 0}`)
    }
    const keys = saved ? [...new Set(keyOf.values())].filter((k) => !k.includes('"')) : []
    const chunks = Array.from({ length: Math.ceil(keys.length / 40) }, (_, i) => keys.slice(i * 40, i * 40 + 40))
    const found = await Promise.all(chunks.map((chunk) => admin.from('price_refs').select('ref_key, status, product_name, prices, fetched_at').in('ref_key', chunk)))
    const byKey = new Map(found.flatMap((f) => (f.data ?? []) as PriceRef[]).map((r) => [r.ref_key, r]))
    for (const [id, key] of keyOf) {
      const ref = byKey.get(key)
      if (ref) refOf.set(id, ref)
    }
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

      {pc === 'on' || saved > 0 ? (
        <div className="box stack" id="pc-refs">
          <h3>PriceCharting reference prices</h3>
          <p className="muted small">
            {pc === 'on'
              ? 'Looks each issue up at PriceCharting and shows its figure under the Longbox price box, for you only. It never fills the box in: you still type the Longbox price yourself.'
              : pc === 'bad'
                ? 'The PriceCharting token in Vercel does not look right: it should be 40 letters and numbers. Look-ups are off until it is fixed.'
                : 'The PriceCharting token is no longer in Vercel, so look-ups are off. The figures already saved are still shown.'}
          </p>
          {pc === 'on' ? <PriceRefs waiting={waiting} saved={saved} back={link()} /> : <PriceRefs waiting={0} saved={saved} back={link()} />}
        </div>
      ) : null}
      {query.cleared === '1' ? <p className="note good" role="status">Every PriceCharting figure has been deleted. Your Longbox prices are unchanged.</p> : null}
      {query.error === 'clear' ? <p className="note bad" role="alert">The PriceCharting figures could not be deleted. Try again.</p> : null}
      {query.error === 'price' ? <p className="note bad" role="alert">That price could not be saved. Try again.</p> : null}
      {query.error === 'delete' ? <p className="note bad" role="alert">That book could not be deleted. It may already be gone.</p> : null}
      {deleted ? <p className="note good" role="status">Deleted {deleted}.</p> : null}
      {edited ? (
        <p className="note good" id="edited" role="status">
          Saved your changes to {edited}.{matched ? ` ${matched === 1 ? '1 other copy of this comic was' : `${matched.toLocaleString('en-US')} other copies of this comic were`} updated to match.` : ''}
        </p>
      ) : null}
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
                  <th>Book</th><th>Condition</th><th className="r">Paid</th><th className="r">Member&apos;s value</th>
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
                        <>{conditionText(b.grade, b.grade_source)} <span className="muted small">{b.grade_source === 'certified' ? '' : `${formatGrade(Number(b.grade))}${b.grade_source === 'ai' ? ', from an AI estimate' : ''}`}</span></>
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
                      {refOf.has(b.id) ? <Reference found={refOf.get(b.id)!} grade={b.grade === null ? null : Number(b.grade)} variant={b.variant} /> : null}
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
        {pc === 'on' || saved > 0
          ? ' PriceCharting figures are a reference for you alone: members never see them and they are not saved as the Longbox price. Graded figures are for professionally graded copies; "check the match" means the title or year did not line up exactly, so compare the name shown with the book. Each figure is refreshed after 30 days.'
          : ''}
      </p>
    </section>
  )
}

/** PriceCharting's figure for one copy, under its Longbox price box. Shown to the admin only. */
function Reference({ found, grade, variant }: { found: PriceRef; grade: number | null; variant: string | null }) {
  if (found.status === 'none') return <span className="small muted pc-ref">PriceCharting: no match</span>
  const figures = figuresFor(found.prices ?? {}, grade)
  return (
    <span className="small pc-ref">
      PriceCharting:{' '}
      {figures.length
        ? figures.map((f, i) => <span key={f.label} className="nowrap">{i ? ' · ' : ''}{f.label} <b className="num">{money(f.cents)}</b></span>)
        : <span className="muted">no price yet</span>}
      <span className="muted">
        <br />
        {found.product_name}
        {found.status === 'unsure' ? ' · check the match' : ''}
        {variant ? ' · regular cover' : ''}
        {' · '}{day(found.fetched_at)}
      </span>
    </span>
  )
}
