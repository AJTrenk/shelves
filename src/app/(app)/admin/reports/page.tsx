import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { day, requireAdmin } from '@/lib/admin'
import { closeReport, reopenReport } from '../actions'

export const metadata: Metadata = { title: 'Admin: reports' }

type Report = { id: string; reporter_id: string; page: string; body: string; status: 'open' | 'done'; created_at: string; done_at: string | null }

export default function AdminReportsPage() {
  return (
    <>
      <section className="stack">
        <h1>Admin</h1>
        <nav className="toolbar" aria-label="Admin">
          <Link className="btn ghost small" href="/admin">Members</Link>
          <Link className="btn ghost small" href="/admin/books">All books</Link>
          <Link className="btn ghost small" href="/admin/comics">Comics</Link>
          <Link className="btn small" href="/admin/reports" aria-current="page">Reports</Link>
        </nav>
      </section>
      <Suspense fallback={<p className="muted">Loading reports</p>}>
        <Reports />
      </Suspense>
    </>
  )
}

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })

async function Reports() {
  const { admin } = await requireAdmin()
  const { data, error } = await admin.from('issue_reports').select('id, reporter_id, page, body, status, created_at, done_at').order('created_at', { ascending: false }).limit(500)
  if (error) throw new Error(error.message)
  const reports = (data ?? []) as Report[]
  const ids = [...new Set(reports.map((r) => r.reporter_id))]
  const { data: who } = ids.length ? await admin.from('profiles').select('id, handle').in('id', ids) : { data: [] }
  const handle = new Map(((who ?? []) as { id: string; handle: string }[]).map((p) => [p.id, p.handle]))
  const open = reports.filter((r) => r.status === 'open').reverse() // oldest first: the queue
  const done = reports.filter((r) => r.status === 'done').slice(0, 100)

  const row = (r: Report) => (
    <li key={r.id}>
      <div>
        <p className="report-body">{r.body}</p>
        <p className="muted small">
          <Link href={`/admin/books?member=${encodeURIComponent(handle.get(r.reporter_id) ?? '')}`}>{handle.get(r.reporter_id) ?? 'A member'}</Link>
          {' · '}{when(r.created_at)}{' · on '}
          <Link href={r.page.startsWith('/') && !r.page.startsWith('//') ? r.page : '/'}>{r.page}</Link>
          {r.done_at ? ` · done ${day(r.done_at)}` : ''}
        </p>
      </div>
      <form className="acts">
        {r.status === 'open' ? (
          <button className="btn small" type="submit" formAction={closeReport.bind(null, r.id)}>Mark done</button>
        ) : (
          <button className="btn ghost small" type="submit" formAction={reopenReport.bind(null, r.id)}>Reopen</button>
        )}
      </form>
    </li>
  )

  return (
    <>
      <section className="panel stack" id="reports-open">
        <h2>Waiting ({open.length})</h2>
        <p className="muted small">
          Problems members sent with the Report a problem button at the foot of every page, oldest first. The page link opens
          as you, so it shows your own data on that page, not the member&apos;s.
        </p>
        {open.length ? <ul className="rows">{open.map(row)}</ul> : <p className="empty">Nothing waiting.</p>}
      </section>
      {done.length ? (
        <section className="panel stack" id="reports-done">
          <h2>Done</h2>
          <ul className="rows">{done.map(row)}</ul>
        </section>
      ) : null}
    </>
  )
}
