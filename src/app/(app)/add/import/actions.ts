'use server'

import { refresh } from 'next/cache'
import { after } from 'next/server'
import { requireUser } from '@/lib/auth'
import { toDate } from '@/lib/books'
import { matchThenFill } from '@/lib/catalog-fill'
import { matchTitles } from '@/lib/share-facts'
import { cleanBook, type ImportBook } from '@/lib/import'
import { issueKey, splitVolume, titleKey } from '@/lib/series'

/** The most books one call saves. The page sends a long import in parts of this size. */
const PART = 300
/** How many of the imported series are matched to the catalog straight away. The rest wait for the Series page. */
const MATCH_NOW = 3

export type ImportPart = {
  /** Books read from the member's file. Every one is checked again here. */
  books: unknown[]
  /** Set on the last part, with the biggest series of the whole import, to start matching them. */
  last?: { series: string[] }
}

/**
 * Saves one part of an import: each row as a book of its own, one per copy,
 * with no photos. Returns how many books were saved, or what went wrong, in
 * which case nothing in this part was saved and it can be sent again.
 */
export async function importBooks(part: ImportPart): Promise<{ added: number; error: string | null }> {
  const { supabase, userId } = await requireUser()
  const books = (Array.isArray(part?.books) ? part.books : []).slice(0, PART).map(cleanBook).filter((b): b is ImportBook => b !== null)

  const rows = books.flatMap((b) => {
    const key = titleKey(b.title)
    const row = {
      owner_id: userId,
      title: b.title,
      issue: b.issue,
      title_key: key,
      issue_key: issueKey(b.issue),
      publisher: b.publisher || null,
      variant: b.variant || null,
      year: b.year,
      run_year: b.runYear ?? splitVolume(b.title).year,
      grade: b.grade,
      grade_source: b.grade === null ? null : b.certified ? 'certified' : 'owner',
      value_cents: b.valueCents,
      paid_cents: b.paidCents,
      cover_price_cents: b.coverCents || null,
      bought_on: toDate(b.boughtOn),
      note: b.note || null,
      box: b.box || null,
      filed_under: b.character || null,
      // A file cannot show a certificate, so a signature comes in as not certified.
      signature: b.signedBy ? 'uncertified' : null,
      signed_by: b.signedBy || null,
    }
    return Array.from({ length: b.copies }, () => row)
  })
  if (rows.length > PART * 4) return { added: 0, error: 'That is too many books in one part. Reload the page and try again.' }

  if (rows.length) {
    const { error } = await supabase.from('books').insert(rows)
    if (error) {
      console.error('importBooks failed', error)
      return { added: 0, error: 'These books could not be saved.' }
    }
    // Books the member now owns come off their wishlist.
    const { data: wishes } = await supabase.from('wishlist').select('id, title_key, issue').eq('owner_id', userId).limit(1000)
    if (wishes?.length) {
      const got = new Set(books.map((b) => `${titleKey(b.title)}|${issueKey(b.issue)}`))
      const done = wishes.filter((w) => got.has(`${w.title_key}|${issueKey(w.issue as string)}`)).map((w) => w.id as string)
      if (done.length) await supabase.from('wishlist').delete().eq('owner_id', userId).in('id', done)
    }
  }

  if (part?.last) {
    // Once the answer has gone back: match the biggest new series to the catalog, so their
    // missing issues, years and stock covers are waiting. The catalog allows few requests an
    // hour, so the rest are matched from the Series page.
    const keys = (Array.isArray(part.last.series) ? part.last.series : []).filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 120).slice(0, MATCH_NOW)
    // Every imported series is matched against other members' copies, which costs the catalog nothing.
    const all = (Array.isArray(part.last.series) ? part.last.series : []).filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 120)
    if (all.length) {
      after(async () => {
        for (const key of keys) await matchThenFill(supabase, userId, key, 6)
        await matchTitles(all)
      })
    }
    refresh()
  }
  return { added: rows.length, error: null }
}
