import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { aiGrades } from '@/lib/allowance'
import { requireUser } from '@/lib/auth'
import { tidyPublisher } from '@/lib/books'
import { titleKey } from '@/lib/series'
import { AddBookForm } from './add-book-form'
import { allRows } from '@/lib/supabase/all-rows'

export const metadata: Metadata = { title: 'Add a book' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function AddPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Add a book</h1>
        <p className="muted lede-sm">
          Photograph the front cover and Longbox fills in the title, issue and publisher. It can also estimate the
          grade from your photos. Setting a grade yourself is always free, and you can grade a book later.{' '}
          <Link href="/add/run">Have several issues of one series? Add a run at once</Link>{' · '}
          <Link href="/add/import">Have a spreadsheet or another app&apos;s export? Import your collection</Link>
        </p>
      </section>
      <Suspense fallback={<p className="muted">Loading</p>}>
        <Form {...props} />
      </Suspense>
    </>
  )
}

async function Form({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  // A wishlist book, or another copy of a book already owned, arrives with its details already known.
  const text = (key: string, max: number) => (typeof query[key] === 'string' ? (query[key] as string).slice(0, max) : '')
  const year = /^(19|20)\d\d$/.test(text('year', 4)) ? text('year', 4) : ''
  const known = { title: text('title', 120), issue: text('issue', 12), publisher: tidyPublisher(text('publisher', 60)), year }
  const anotherCopy = query.copy === '1' && known.title !== ''
  const [grades, { data: owned }] = await Promise.all([aiGrades(supabase, userId), allRows<{ title: string }>((from, to) => supabase.from('books').select('title').eq('owner_id', userId).order('id').range(from, to))])
  // The series the member already has, most books first, so a book scanned under a shorter or
  // longer title ("Moon Knight" for "Moon Knight: Fist of Khonshu") can be filed with the rest.
  const counts = new Map<string, { title: string; key: string; books: number }>()
  for (const b of owned ?? []) {
    const key = titleKey(b.title as string)
    const seen = counts.get(key) ?? { title: b.title as string, key, books: 0 }
    counts.set(key, { ...seen, books: seen.books + 1 })
  }
  const mySeries = [...counts.values()].sort((a, b) => b.books - a.books).slice(0, 500)
  return (
    <>
      {anotherCopy ? (
        <p className="note good" role="status">
          Adding another copy of {known.title} #{known.issue || '1'}. Each copy is kept on its own, with its own photos,
          grade and price.
        </p>
      ) : null}
      <AddBookForm
        key={`${known.title}#${known.issue}#${anotherCopy}`}
        userId={userId}
        aiLeft={grades.left}
        aiLimit={grades.limit}
        readLimit={grades.reads}
        unlimited={grades.unlimited}
        known={known}
        mySeries={mySeries}
      />
    </>
  )
}
