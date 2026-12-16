import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { RescanCovers } from '@/components/rescan-covers'
import { aiCents, day, phoneLabel, requireAdmin, type AdminMember, type AdminOverview } from '@/lib/admin'
import { money, PLANS } from '@/lib/books'

export const metadata: Metadata = { title: 'Admin' }

// Reading cover prices off saved photos runs from this page and can take a while.
export const maxDuration = 60

export default function AdminPage() {
  return (
    <>
      <section className="stack">
        <h1>Admin</h1>
        <p className="muted lede-sm">
          Every member and every book on Longbox. Only admin accounts can open this page. Members&apos; names, emails
          and phone numbers are private: keep what you see here to yourself.
        </p>
        <nav className="toolbar" aria-label="Admin">
          <Link className="btn small" href="/admin" aria-current="page">Members</Link>
          <Link className="btn ghost small" href="/admin/books">All books</Link>
          <Link className="btn ghost small" href="/admin/comics">Comics</Link>
          <Link className="btn ghost small" href="/admin/reports">Reports</Link>
        </nav>
      </section>
      <Suspense fallback={<p className="muted">Loading the dashboard</p>}>
        <Dashboard />
      </Suspense>
    </>
  )
}

async function Dashboard() {
  const { admin } = await requireAdmin()
  const [overview, members, priced, unread, unchecked] = await Promise.all([
    admin.rpc('admin_overview'),
    admin.rpc('admin_member_list'),
    admin.from('book_prices').select('book_id', { count: 'exact', head: true }),
    // Books with a front photo whose cover has not been checked for a price yet.
    admin.from('books').select('id', { count: 'exact', head: true }).is('cover_price_cents', null).is('cover_price_checked_at', null).not('photo_front', 'is', null),
    // Front photos nobody has checked for being the right way up.
    admin.from('books').select('id', { count: 'exact', head: true }).is('photo_checked_at', null).not('photo_front', 'is', null),
  ])
  if (overview.error || members.error) throw new Error((overview.error ?? members.error)?.message)
  const o = (Array.isArray(overview.data) ? overview.data[0] : overview.data) as AdminOverview
  const list = members.data as AdminMember[]
  const gradeCents = aiCents('grade', Number(o.grade_tokens_in), Number(o.grade_tokens_out))
  const readCents = aiCents('read', Number(o.read_tokens_in), Number(o.read_tokens_out))
  const paying = list.filter((m) => m.plan !== 'free')
  const income = paying.reduce((sum, m) => sum + PLANS[m.plan].monthlyCents, 0)
  const paid = list.reduce((sum, m) => sum + Number(m.paid_cents), 0)
  const worth = list.reduce((sum, m) => sum + Number(m.value_cents), 0)

  return (
    <>
      <section className="kv" id="totals">
        <div><span className="lbl">Members</span><b>{o.members.toLocaleString('en-US')}</b><span className="muted small">{o.members_week} new in 7 days</span></div>
        <div><span className="lbl">Books</span><b>{o.books.toLocaleString('en-US')}</b><span className="muted small">{o.books_week} added in 7 days</span></div>
        <div><span className="lbl">Listed for sale or trade</span><b>{o.listed.toLocaleString('en-US')}</b></div>
        <div><span className="lbl">Value of all books</span><b>{money(worth)}</b><span className="muted small">members paid {money(paid)}</span></div>
        <div><span className="lbl">Longbox prices set</span><b>{(priced.count ?? 0).toLocaleString('en-US')}</b><span className="muted small"><Link href="/admin/books?unpriced=1">{Math.max(0, o.books - (priced.count ?? 0)).toLocaleString('en-US')} still to price</Link></span></div>
        <div><span className="lbl">Paying members</span><b>{paying.length}</b><span className="muted small">{money(income)} a month</span></div>
        <div><span className="lbl">AI grades this month</span><b>{o.grades_month.toLocaleString('en-US')}</b><span className="muted small">cost about {money(Math.round(gradeCents))}</span></div>
        <div><span className="lbl">Covers read this month</span><b>{o.reads_month.toLocaleString('en-US')}</b><span className="muted small">cost about {money(Math.round(readCents))}</span></div>
      </section>

      <section className="panel stack" id="cover-prices">
        <h2>Cover prices</h2>
        <p className="muted">
          Reads the original cover price off the saved front cover photo of every book that does not have one. A book
          with no purchase price then counts its cover price as what was paid. Each cover is read once, at about a
          thirtieth of a cent, and it does not use any member&apos;s monthly cover reads. A cover with no readable price
          is left blank: use Edit on the All books list to type it in.
        </p>
        <RescanCovers missing={unread.count ?? 0} />
      </section>

      <section className="panel stack" id="cover-photos">
        <h2>Sideways photos</h2>
        <p className="muted">
          Looks at the saved front cover photo of every book and turns the ones that are lying on their side or upside
          down, so every cover stands upright. Claude judges which way is up, mostly from the small print on the cover.
          Each photo is looked at once, at about a thirtieth of a cent. If one still comes out wrong, the member (or
          you, on your own books) can fix it with Turn photo on the book&apos;s page.
        </p>
        <RescanCovers kind="photos" missing={unchecked.count ?? 0} />
      </section>

      <section className="panel stack" id="members">
        <h2>Members</h2>
        <div className="scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Username</th><th>Name</th><th>Email</th><th>Phone</th><th>Plan</th>
                <th className="r">Books</th><th className="r">Paid</th><th className="r">Value</th><th className="r">Listed</th><th className="r">Grades</th><th className="r">Reads</th>
                <th>Joined</th><th>Last login</th>
              </tr>
            </thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id}>
                  <td>
                    <Link href={`/admin/books?member=${m.id}`}><b>{m.handle}</b></Link>
                    {m.is_admin ? <> <span className="chip ok">Admin</span></> : null}
                  </td>
                  <td>{m.full_name ?? <span className="muted">Not given</span>}</td>
                  <td>
                    {m.email ?? <span className="muted">None</span>}
                    {m.confirmed ? null : <> <span className="chip quiet">Not confirmed</span></>}
                  </td>
                  <td className="nowrap">{phoneLabel(m.phone) ?? <span className="muted">Not given</span>}</td>
                  <td>{PLANS[m.plan].name}{m.unlimited_ai ? <> <span className="chip ok">Unlimited AI</span></> : null}</td>
                  <td className="r num">{m.books.toLocaleString('en-US')}</td>
                  <td className="r num">{money(Number(m.paid_cents))}</td>
                  <td className="r num">{money(Number(m.value_cents))}</td>
                  <td className="r num">{m.listed.toLocaleString('en-US')}</td>
                  <td className="r num nowrap">{m.grades_month}{m.unlimited_ai ? null : <span className="muted"> / {PLANS[m.plan].grades}</span>}</td>
                  <td className="r num nowrap">{m.reads_month}{m.unlimited_ai ? null : <span className="muted"> / {PLANS[m.plan].reads.toLocaleString('en-US')}</span>}</td>
                  <td className="nowrap">{day(m.joined)}</td>
                  <td className="nowrap">{day(m.last_login) ?? <span className="muted">Never</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Paid counts the original cover price for a book the member gave no purchase price for. Value is the
          Longbox recommended price for each book, or the member&apos;s own estimate, then what they paid, where you
          have not set one. Grades and reads
          are for this calendar month, against the member&apos;s plan limit. Click a username to see
          that member&apos;s books. AI cost is worked out from the tokens each grade and read used.
        </p>
      </section>
    </>
  )
}
