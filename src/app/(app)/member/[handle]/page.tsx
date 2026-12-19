import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { BookGrid, type GridBook } from '@/components/book-grid'
import { SubmitButton } from '@/components/submit-button'
import { acceptConnection, requestConnection } from '@/app/(app)/connections/actions'
import { requireUser } from '@/lib/auth'
import { markLabels, type Book } from '@/lib/books'
import { characterOf } from '@/lib/characters'
import { loadConnections, standing } from '@/lib/connections'
import { photoUrl } from '@/lib/env'
import { allRows } from '@/lib/supabase/all-rows'

export const metadata: Metadata = { title: 'A member’s collection' }

type Props = { params: Promise<{ handle: string }> }

/** What a connection is shown of a book: never what was paid or the owner's value. */
type Shown = Pick<
  Book,
  'id' | 'title' | 'issue' | 'publisher' | 'variant' | 'signature' | 'signed_by' | 'remarked' | 'remark_by' | 'year' | 'grade' | 'grade_source' | 'ask_cents' | 'for_trade' | 'photo_front' | 'stock_cover'
>

export default function MemberPage(props: Props) {
  return (
    <Suspense fallback={<p className="muted">Loading their collection</p>}>
      <Member {...props} />
    </Suspense>
  )
}

async function Member({ params }: Props) {
  const [{ handle: raw }, { supabase, userId }] = await Promise.all([params, requireUser()])
  const handle = decodeURIComponent(raw).toLowerCase()
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) notFound()
  const { data: member } = await supabase.from('profiles').select('id, handle').eq('handle', handle).maybeSingle()
  if (!member) notFound()
  if (member.id === userId) redirect('/shelf')

  const state = standing(await loadConnections(supabase, userId), member.id)
  if (state !== 'connected') {
    return (
      <section className="auth" style={{ margin: 0, maxWidth: 680 }}>
        <h1>{member.handle}</h1>
        <div className="panel stack">
          <p>
            {state === 'outgoing'
              ? `You have asked to connect with ${member.handle}. You will see their collection once they accept.`
              : state === 'incoming'
                ? `${member.handle} has asked to connect with you. Accept to see each other’s collections.`
                : `You and ${member.handle} are not connected, so their collection is private.`}
          </p>
          {state === 'incoming' ? (
            <form action={acceptConnection.bind(null, member.id)}><SubmitButton busy="Accepting">Accept their request</SubmitButton></form>
          ) : state === 'none' ? (
            <form action={requestConnection.bind(null, member.id)}><SubmitButton busy="Sending">Ask to connect</SubmitButton></form>
          ) : null}
          <p className="small"><Link href="/connections">Back to your connections</Link></p>
        </div>
      </section>
    )
  }

  const { data, error } = await allRows((from, to) =>
    supabase
      .from('connection_books')
      .select('id, title, issue, publisher, variant, signature, signed_by, remarked, remark_by, year, grade, grade_source, ask_cents, for_trade, photo_front, stock_cover')
      .eq('owner_id', member.id)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to),
  )
  if (error) throw new Error(error.message)
  const books: GridBook[] = (data as Shown[]).map((b) => ({
    id: b.id,
    title: b.title,
    issue: b.issue,
    publisher: b.publisher,
    variantNote: b.variant,
    marks: markLabels(b),
    year: b.year,
    grade: b.grade === null ? null : Number(b.grade),
    source: b.grade_source,
    photo: photoUrl(b.photo_front),
    stock: b.stock_cover,
    askCents: b.ask_cents,
    forTrade: b.for_trade,
    // Worked out from the title: a member's own filing and boxes are not shared with connections.
    character: characterOf(b.title),
  }))

  return (
    <>
      <section className="stack">
        <h1>{member.handle}&apos;s collection</h1>
        <p className="muted lede-sm">
          {books.length === 1 ? '1 book' : `${books.length.toLocaleString('en-US')} books`}. You see this because you
          and {member.handle} are connected. A price shows only on books they have listed for sale.{' '}
          <Link href="/connections">Your connections</Link>
        </p>
      </section>
      <section className="stack" style={{ gap: 18 }}>
        <BookGrid books={books} variant="member" empty={`${member.handle} has not added any books yet.`} />
      </section>
    </>
  )
}
