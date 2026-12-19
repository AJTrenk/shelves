import Link from 'next/link'

const WAYS = [
  { href: '/add', title: 'One book', about: 'With a photo of the cover, or without' },
  { href: '/add/run', title: 'A run of issues', about: 'Several issues of one series at once' },
  { href: '/add/import', title: 'A whole collection', about: 'From a spreadsheet or another comic app' },
] as const

/** The three ways to add books, as buttons across the top of each of their pages. */
export function AddWays({ here }: { here: (typeof WAYS)[number]['href'] }) {
  return (
    <nav className="ways" aria-label="Ways to add books">
      {WAYS.map((w) => (
        <Link key={w.href} href={w.href} aria-current={w.href === here ? 'page' : undefined}>
          <b>{w.title}</b>
          <span>{w.about}</span>
        </Link>
      ))}
    </nav>
  )
}
