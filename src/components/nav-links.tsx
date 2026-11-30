'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LINKS = [
  { href: '/home', label: 'Home', match: /^\/home/ },
  { href: '/shelf', label: 'Collection', match: /^\/(shelf|book)/ },
  { href: '/series', label: 'Series', match: /^\/series/ },
  { href: '/wishlist', label: 'Wishlist', match: /^\/wishlist/ },
  { href: '/add', label: 'Add a book', match: /^\/add/ },
  { href: '/market', label: 'Marketplace', match: /^\/market/ },
  { href: '/connections', label: 'Connections', match: /^\/(connections|member)/ },
]

export function NavLinks() {
  return <Links path={usePathname()} />
}

/** `path` is empty while the page address is still loading: links show, none highlighted. */
export function Links({ path = '' }: { path?: string }) {
  return (
    <nav className="nav" aria-label="Main">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.match.test(path) ? 'page' : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  )
}
