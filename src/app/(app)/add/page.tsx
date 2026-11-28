import type { Metadata } from 'next'
import { Suspense } from 'react'
import { aiGradesLeft } from '@/lib/allowance'
import { requireUser } from '@/lib/auth'
import { AI_MONTHLY_ALLOWANCE } from '@/lib/books'
import { AddBookForm } from './add-book-form'

export const metadata: Metadata = { title: 'Add a book' }

export default function AddPage() {
  return (
    <>
      <section className="stack">
        <h1>Add a book</h1>
        <p className="muted lede-sm">
          Photograph the front cover. Longbox reads the title, checks the condition and gives you an estimated grade
          on the standard 0.5 to 10.0 scale. Free for every member, up to {AI_MONTHLY_ALLOWANCE} AI grades a month.
          Setting a grade yourself is always free and unlimited.
        </p>
      </section>
      <Suspense fallback={<p className="muted">Loading</p>}>
        <Form />
      </Suspense>
    </>
  )
}

async function Form() {
  const { supabase, userId } = await requireUser()
  return <AddBookForm userId={userId} aiLeft={await aiGradesLeft(supabase, userId)} />
}
