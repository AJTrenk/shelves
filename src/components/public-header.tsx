import Link from 'next/link'
import { Logo } from '@/components/book-bits'

/** The top bar a visitor sees on the public pages: the logo, the release calendar, the Marketplace, and the way in. */
export function PublicHeader() {
  return (
    <header className="top">
      <div className="wrap">
        <Logo href="/" />
        <div className="pub">
          <Link className="btn ghost small" href="/releases">New comics</Link>
          <Link className="btn ghost small" href="/marketplace">Marketplace</Link>
          <Link className="btn ghost small" href="/login">Log in</Link>
          <Link className="btn key small" href="/login?mode=signup">Sign up free</Link>
        </div>
      </div>
    </header>
  )
}
