import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { Logo } from '@/components/book-bits'
import { Links, NavLinks } from '@/components/nav-links'
import { ReportIssue } from '@/components/report-issue'
import { logout } from '@/app/login/actions'

// Member pages are private: search engines are told not to list them.
export const metadata: Metadata = { robots: { index: false, follow: false } }

// Frame for the member pages. proxy.ts keeps logged-out visitors away, and
// each page checks the login again before it reads any data.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Logo href="/home" />
          <Suspense fallback={<Links />}>
            <NavLinks />
          </Suspense>
          <form action={logout} className="out">
            <Link className="btn key add-book" href="/add">
              <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 1.5v9M1.5 6h9" />
              </svg>
              Add a book
            </Link>
            <Link className="btn ghost small" href="/account">Account</Link>
            <button className="btn ghost small" type="submit">Log out</button>
          </form>
        </div>
      </header>
      <main className="wrap">{children}</main>
      <footer className="wrap foot">
        <Suspense fallback={null}>
          <ReportIssue />
        </Suspense>
      </footer>
    </>
  )
}
