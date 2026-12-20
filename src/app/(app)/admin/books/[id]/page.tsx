import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { MarksField, PublisherField, VariantField } from '@/components/book-fields'
import { DeleteButton } from '@/components/delete-button'
import { SubmitButton } from '@/components/submit-button'
import { requireAdmin } from '@/lib/admin'
import { priceInput, type Book } from '@/lib/books'
import { photoUrl } from '@/lib/env'
import { adminSaveBook, deleteBook } from '../actions'

export const metadata: Metadata = { title: 'Admin: edit a book' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function AdminEditBookPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Admin</h1>
        <nav className="toolbar" aria-label="Admin">
          <Link className="btn ghost small" href="/admin">Members</Link>
          <Link className="btn ghost small" href="/admin/books">All books</Link>
          <Link className="btn ghost small" href="/admin/comics">Comics</Link>
          <Link className="btn ghost small" href="/admin/reports">Reports</Link>
        </nav>
      </section>
      <Suspense fallback={<p className="muted">Loading the book</p>}>
        <EditBook {...props} />
      </Suspense>
    </>
  )
}

type Editable = Pick<Book, 'id' | 'owner_id' | 'title' | 'issue' | 'publisher' | 'year' | 'variant' | 'signature' | 'signed_by' | 'remarked' | 'remark_by' | 'cover_price_cents' | 'photo_front'>

async function EditBook({ params, searchParams }: Props) {
  const [{ id }, query, { admin }] = await Promise.all([params, searchParams, requireAdmin()])
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const { data } = await admin
    .from('books')
    .select('id, owner_id, title, issue, publisher, year, variant, signature, signed_by, remarked, remark_by, cover_price_cents, photo_front')
    .eq('id', id)
    .maybeSingle()
  if (!data) notFound()
  const b = data as Editable
  const { data: owner } = await admin.from('profiles').select('handle').eq('id', b.owner_id).maybeSingle()
  const handle = (owner?.handle as string | undefined) ?? 'a member'
  // Where to go back to: the list as the admin left it.
  const asked = typeof query.back === 'string' ? query.back : ''
  const back = /^\/admin\/books(\?[\w=&%.+-]*)?$/.test(asked) ? asked : '/admin/books'
  const photo = photoUrl(b.photo_front)

  return (
    <section className="auth" style={{ margin: 0, maxWidth: 680 }}>
      <form className="panel form" id="edit-book" action={adminSaveBook.bind(null, b.id)}>
        <h2>Edit {b.title} #{b.issue}</h2>
        <p className="muted small">
          This is {handle}&apos;s copy. What you save here changes the book in their collection, and they are not told.
          {photo ? <> <a href={photo} target="_blank" rel="noreferrer">Open the front cover photo</a> to check it against.</> : null}
        </p>
        {query.error ? <p className="note bad" role="alert">{query.error === 'title' ? 'A book needs a title.' : 'That could not be saved. Try again.'}</p> : null}
        <input type="hidden" name="back" value={back} />
        <div className="row2">
          <div className="field"><label htmlFor="e-title">Title</label><input id="e-title" name="title" type="text" required maxLength={120} defaultValue={b.title} /></div>
          <div className="field"><label htmlFor="e-issue">Issue</label><input id="e-issue" name="issue" type="text" maxLength={12} defaultValue={b.issue} /></div>
        </div>
        <div className="row2">
          <div className="field"><label htmlFor="e-pub">Publisher</label><PublisherField id="e-pub" name="publisher" defaultValue={b.publisher ?? ''} /></div>
          <div className="field"><label htmlFor="e-year">Year</label><input id="e-year" name="year" type="number" min={1900} max={2100} defaultValue={b.year ?? ''} /></div>
        </div>
        <div className="field">
          <label htmlFor="e-cover-price">Original cover price ($)</label>
          <input id="e-cover-price" name="cover_price" type="number" min={0} step={0.01} inputMode="decimal" placeholder="1.00" defaultValue={priceInput(b.cover_price_cents)} />
        </div>
        <VariantField id="e-variant" name="variant" defaultValue={b.variant ?? ''} />
        <MarksField
          id="e-marks"
          defaultValue={{ signed: b.signature !== null, signedBy: b.signed_by ?? '', kind: b.signature ?? 'uncertified', remarked: b.remarked, remarkBy: b.remark_by ?? '' }}
        />
        <label className="check" id="e-match-row">
          <input id="e-match" name="match" type="checkbox" value="1" defaultChecked />
          <span>
            <b>Update other members&apos; copies of this comic to match</b>
            <br />
            <span className="muted small">
              A year, publisher or cover price you change here is put on every other copy of {b.title} #{b.issue}. Copies
              whose own year is far from this one are taken to be another run and left alone. The title, issue,
              variant and signatures are never copied.
            </span>
          </span>
        </label>
        <div className="acts">
          <SubmitButton busy="Saving">Save changes</SubmitButton>
          <Link className="btn ghost" href={back}>Cancel</Link>
        </div>
        <p className="muted small">
          The grade, what the member paid and their own value are theirs and are not changed here. The Longbox
          recommended price is set on the All books list.
        </p>
      </form>
      <div id="delete-book" style={{ marginTop: 20 }}>
        <DeleteButton
          action={deleteBook.bind(null, b.id)}
          fields={{ back }}
          label="Delete this book"
          question={`Delete ${b.title} #${b.issue} from ${handle}'s collection, with its photos and Longbox price? ${handle} is not told, and it cannot be undone.`}
        />
      </div>
    </section>
  )
}
