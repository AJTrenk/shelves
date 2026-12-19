'use client'

import { useRouter } from 'next/navigation'
import { useId } from 'react'

const WAYS = [
  { href: '/add', title: 'One book', about: 'With a photo of the cover, or without.' },
  { href: '/add/run', title: 'A run of issues', about: 'Several issues of one series at once.' },
  { href: '/add/import', title: 'A whole collection', about: 'From a spreadsheet or another comic app.' },
] as const

/**
 * The three ways to add books, as one drop-down at the top of each of their
 * pages: choosing another way opens its page. One line under it says what the
 * way on screen is for.
 */
export function AddWays({ here }: { here: (typeof WAYS)[number]['href'] }) {
  const router = useRouter()
  const id = useId()
  const now = WAYS.find((w) => w.href === here) ?? WAYS[0]
  return (
    <div className="ways">
      <label htmlFor={id}>What are you adding?</label>
      <select id={id} className="add-way" value={here} onChange={(e) => router.push(e.target.value)}>
        {WAYS.map((w) => <option key={w.href} value={w.href}>{w.title}</option>)}
      </select>
      <span className="muted small">{now.about}</span>
    </div>
  )
}
