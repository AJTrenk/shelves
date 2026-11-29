import type { Metadata } from 'next'
import { Suspense } from 'react'
import { aiGrades } from '@/lib/allowance'
import { requireUser } from '@/lib/auth'
import { tidyPublisher } from '@/lib/books'
import { AddBookForm } from './add-book-form'

export const metadata: Metadata = { title: 'Add a book' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function AddPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Add a book</h1>
        <p className="muted lede-sm">
          Photograph the front cover. Longbox can read the title, issue and publisher from it, and can also check the
          condition and give you an estimated grade on the standard 0.5 to 10.0 scale. Your plan sets how many covers
          it reads and how many books it grades each month.
          Setting a grade yourself is always free and unlimited, and you can also add a book now and grade it later.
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
  const grades = await aiGrades(supabase, userId)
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
      />
    </>
  )
}
