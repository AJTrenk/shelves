import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fillBlanks, spreadCorrection, type Change, type Copy, type Facts } from '@/lib/shared-facts'
import { allRows } from '@/lib/supabase/all-rows'
import { createAdminClient } from '@/lib/supabase/server'

// Keeps every member's copy of a comic saying the same year, publisher and
// cover price. This reaches into other members' books, which a member's own
// login cannot do, so it runs with the server's key, and writes only those
// three facts and the note of which ones Longbox filled in.

type Row = Copy & { title_key: string | null; issue_key: string | null }

const COLUMNS = 'id, title_key, issue_key, year, publisher, cover_price_cents, variant, catalog_filled'

const comicKey = (r: { title_key: string | null; issue_key: string | null }) => `${r.title_key ?? ''}|${r.issue_key ?? ''}`

function byComic(rows: Row[]) {
  const comics = new Map<string, Row[]>()
  for (const r of rows) {
    if (!r.title_key || !r.issue_key) continue
    const key = comicKey(r)
    comics.set(key, [...(comics.get(key) ?? []), r])
  }
  return comics
}

/** Writes the changes, a few at a time. Returns how many books were changed. */
async function write(db: SupabaseClient, changes: Change[]) {
  let done = 0
  for (let i = 0; i < changes.length; i += 20) {
    const answers = await Promise.all(changes.slice(i, i + 20).map((c) => db.from('books').update(c.patch).eq('id', c.id)))
    for (const a of answers) {
      if (a.error) console.error('Matching a comic\'s details failed', a.error)
      else done++
    }
  }
  return done
}

/**
 * Fills in blanks on every copy of the comics in these series, from what the
 * other copies say. Called after a member adds or edits a book. Never throws.
 */
export async function matchTitles(titleKeys: string[]): Promise<number> {
  try {
    const db = createAdminClient()
    const keys = [...new Set(titleKeys.filter((k) => typeof k === 'string' && k.length > 0))].slice(0, 2000)
    if (!db || !keys.length) return 0
    let filled = 0
    // A request can only name so many titles.
    for (let i = 0; i < keys.length; i += 40) {
      const { data, error } = await allRows<Row>((from, to) => db.from('books').select(COLUMNS).in('title_key', keys.slice(i, i + 40)).order('id').range(from, to))
      if (error) throw new Error(error.message)
      filled += await write(db, [...byComic(data ?? []).values()].flatMap(fillBlanks))
    }
    return filled
  } catch (problem) {
    console.error('Matching comic details failed', problem)
    return 0
  }
}

/**
 * An admin corrected a book. The other copies of the same comic are brought
 * into line with it, then any blanks left are filled. Returns how many other
 * books were changed. Never throws.
 */
export async function matchCorrection(book: { id: string; title_key: string; issue_key: string }, before: Facts & { variant: string | null }, after: Facts & { variant: string | null }): Promise<number> {
  try {
    const db = createAdminClient()
    if (!db || !book.title_key || !book.issue_key) return 0
    const { data, error } = await allRows<Row>((from, to) => db.from('books').select(COLUMNS).eq('title_key', book.title_key).eq('issue_key', book.issue_key).order('id').range(from, to))
    if (error) throw new Error(error.message)
    const changed = await write(db, spreadCorrection((data ?? []).filter((r) => r.id !== book.id), before, after))
    return changed + (await matchTitles([book.title_key]))
  } catch (problem) {
    console.error('Matching a correction failed', problem)
    return 0
  }
}

/** For the admin page: every blank that other members' copies could fill, across the whole site. */
export async function findBlanksToFill(db: SupabaseClient): Promise<Change[]> {
  const { data, error } = await allRows<Row>((from, to) => db.from('books').select(COLUMNS).order('id').range(from, to), 200_000)
  if (error) throw new Error(error.message)
  return [...byComic(data ?? []).values()].flatMap(fillBlanks)
}

/** Fills up to `max` of those books. Returns how many were filled and how many are left. */
export async function fillBlanksEverywhere(db: SupabaseClient, max = 150) {
  const changes = await findBlanksToFill(db)
  const filled = await write(db, changes.slice(0, max))
  return { filled, left: changes.length - filled }
}
