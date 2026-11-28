'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LINKS = [
  { href: '/shelf', label: 'My shelf', match: /^\/(shelf|book)/ },
  { href: '/add', label: 'Add a book', match: /^\/add/ },
  { href: '/market', label: 'Marketplace', match: /^\/market/ },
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
