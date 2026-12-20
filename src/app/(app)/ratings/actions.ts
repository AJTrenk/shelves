'use server'

import { refresh } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { isTier, oneEach, rankAll, rankAt, ratingKey, tierOf, type Rating } from '@/lib/ratings'
import { issueKey, titleKey } from '@/lib/series'
import { allRows } from '@/lib/supabase/all-rows'

const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

export type Rated = { error: string | null; score?: number; place?: number; total?: number }

type Row = Rating & { book_id: string | null }

/**
 * Rates one of the member's comics, or rates it again. `tier` is whether they
 * liked it (1), thought it was fine (2) or did not like it (3); `position` is
 * where it goes among the other comics in that tier, counting from 0 at the
 * top, as settled by the "which did you like more?" questions.
 */
export async function rateBook(bookId: string, tier: number, position: number): Promise<Rated> {
  const { supabase, userId } = await requireUser()
  if (!isId(bookId) || !isTier(tier) || !Number.isFinite(position)) return { error: 'That rating could not be saved. Try again.' }
  const [bookQuery, ratingsQuery] = await Promise.all([
    supabase.from('books').select('id, title, issue').eq('id', bookId).eq('owner_id', userId).maybeSingle(),
    allRows<Row>((from, to) => supabase.from('comic_ratings').select('id, book_id, title, issue, title_key, issue_key, tier, rank').eq('owner_id', userId).order('id').range(from, to)),
  ])
  const book = bookQuery.data as { id: string; title: string; issue: string } | null
  if (bookQuery.error || ratingsQuery.error || !book) {
    console.error('rateBook could not read', bookQuery.error ?? ratingsQuery.error)
    return { error: book || bookQuery.error || ratingsQuery.error ? 'That rating could not be saved. Try again.' : 'That book is no longer in your collection.' }
  }
  const all = (ratingsQuery.data ?? []).map((r) => ({ ...r, rank: Number(r.rank) }))
  const comic = { title: book.title, issue: book.issue, title_key: titleKey(book.title), issue_key: issueKey(book.issue) }
  // Ratings this comic already has: made from this copy, or from another copy of the same issue.
  const same = all.filter((r) => r.book_id === book.id || ratingKey(r) === ratingKey(comic))
  const keep = same.find((r) => r.book_id === book.id) ?? same[0] ?? null
  const others = tierOf(oneEach(all.filter((r) => !same.includes(r))), tier)

  let rank = rankAt(others, position)
  if (rank === null) {
    // The comics either side sit too close for a number between them: space the tier out again, then place it.
    for (let i = 0; i < others.length; i += 20) {
      const answers = await Promise.all(others.slice(i, i + 20).map((r, n) => supabase.from('comic_ratings').update({ rank: i + n }).eq('id', r.id).eq('owner_id', userId)))
      const failed = answers.find((a) => a.error)
      if (failed) {
        console.error('rateBook could not renumber', failed.error)
        return { error: 'That rating could not be saved. Try again.' }
      }
    }
    others.forEach((r, i) => (r.rank = i))
    rank = rankAt(others, position) ?? others.length
  }

  // A second rating of the same comic is dropped first, so the one kept can take over its book.
  const extra = same.filter((r) => r !== keep).map((r) => r.id)
  if (extra.length) {
    const { error } = await supabase.from('comic_ratings').delete().eq('owner_id', userId).in('id', extra)
    if (error) console.error('rateBook could not drop a second rating', error)
  }
  const row = { ...comic, book_id: book.id, tier, rank, updated_at: new Date().toISOString() }
  const { data: saved, error } = keep
    ? await supabase.from('comic_ratings').update(row).eq('id', keep.id).eq('owner_id', userId).select('id').maybeSingle()
    : await supabase.from('comic_ratings').insert(row).select('id').maybeSingle()
  if (error || !saved) {
    console.error('rateBook could not save', error)
    return { error: 'That rating could not be saved. Try again.' }
  }
  const ranked = rankAll(oneEach([...all.filter((r) => !same.includes(r)), { ...comic, id: saved.id as string, book_id: book.id, tier, rank }]))
  const mine = ranked.find((r) => r.id === saved.id)
  refresh()
  return { error: null, score: mine?.score, place: mine?.place, total: ranked.length }
}

/** Takes a comic's rating away. The comics below it each move up a place. */
export async function removeRating(ratingId: string): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()
  if (!isId(ratingId)) return { error: 'That rating could not be removed. Try again.' }
  const { data: one } = await supabase.from('comic_ratings').select('title_key, issue_key').eq('id', ratingId).eq('owner_id', userId).maybeSingle()
  // Every rating of that comic goes, so an older one cannot take its place.
  const { error } = one
    ? await supabase.from('comic_ratings').delete().eq('owner_id', userId).eq('title_key', one.title_key).eq('issue_key', one.issue_key)
    : await supabase.from('comic_ratings').delete().eq('owner_id', userId).eq('id', ratingId)
  if (error) console.error('removeRating failed', error)
  refresh()
  return { error: error ? 'That rating could not be removed. Try again.' : null }
}
