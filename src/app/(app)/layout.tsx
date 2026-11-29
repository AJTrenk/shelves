import Link from 'next/link'
import { Suspense } from 'react'
import { Logo } from '@/components/book-bits'
import { Links, NavLinks } from '@/components/nav-links'
import { logout } from '@/app/login/actions'

// Frame for the member pages. proxy.ts keeps logged-out visitors away, and
// each page checks the login again before it reads any data.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Logo href="/shelf" />
          <Suspense fallback={<Links />}>
            <NavLinks />
          </Suspense>
          <form action={logout} className="out">
            <Link className="btn ghost small" href="/account">Account</Link>
            <button className="btn ghost small" type="submit">Log out</button>
          </form>
        </div>
      </header>
      <main className="wrap">{children}</main>
    </>
  )
}
