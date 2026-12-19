import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import { ownKey } from '@/lib/import'
import { splitVolume } from '@/lib/series'
import { allRows } from '@/lib/supabase/all-rows'
import { ImportTool } from './import-tool'

export const metadata: Metadata = { title: 'Import your collection' }

export default function ImportPage() {
  return (
    <>
      <section className="stack">
        <h1>Import your collection</h1>
        <p className="muted lede-sm">
          Bring in a spreadsheet, or the export from another comic app, and Longbox adds every book in one go. Nothing is
          saved until you have seen what it found. Books come in without photos; you can add those later.{' '}
          <Link href="/add">Add one book with photos instead</Link>
        </p>
      </section>
      <Suspense fallback={<p className="muted">Loading</p>}>
        <Tool />
      </Suspense>
    </>
  )
}

async function Tool() {
  const { supabase, userId } = await requireUser()
  // What the member already has, so a book already in the collection is not added twice.
  const { data, error } = await allRows<{ title: string; issue: string; variant: string | null }>((from, to) =>
    supabase.from('books').select('title, issue, variant').eq('owner_id', userId).order('id').range(from, to),
  )
  if (error) throw new Error(error.message)
  const books = data ?? []
  const owned = [...new Set(books.map(ownKey))]
  // Titles that name their run, "Iron Man (2024)": an import files that run's books with them.
  const runTitles = [...new Set(books.map((b) => b.title).filter((t) => splitVolume(t).year !== null))]
  return <ImportTool owned={owned} runTitles={runTitles} />
}
