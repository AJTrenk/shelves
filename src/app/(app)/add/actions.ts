'use server'

import { refresh } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { isOnScale, toCents } from '@/lib/books'
import { titleKey } from '@/lib/series'

export type NewBook = {
  title: string
  issue: string
  publisher: string
  year: string
  value: string
  paid: string
  /** The member's own grade, or null to use the AI estimate in `aiGradeId`. */
  ownGrade: number | null
  certified: boolean
  aiGradeId: string | null
  photos: { front: string | null; back: string | null; spine: string | null }
}

/** Saves a book to the member's collection. `error` is a message to show, or null when the book was saved. */
export async function addBook(input: NewBook): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()

  const title = input.title.trim().slice(0, 120)
  if (!title) return { error: 'Add a title first.' }
  const year = parseInt(input.year, 10)
  const useAi = input.ownGrade === null
  if (useAi && !input.aiGradeId) return { error: 'Grade it with AI or set your own grade.' }
  if (!useAi && !isOnScale(input.ownGrade!)) return { error: 'Pick a grade from the list.' }

  // A photo path only counts if it sits in this member's own folder.
  const own = (path: string | null) => (path && path.startsWith(`${userId}/`) ? path : null)

  const issue = input.issue.trim().replace(/^#/, '').slice(0, 12) || '1'
  const { error } = await supabase.from('books').insert({
    owner_id: userId,
    title,
    issue,
    publisher: input.publisher.trim().slice(0, 60) || null,
    year: year >= 1900 && year <= 2100 ? year : null,
    // For an AI grade the database fills in the real numbers from the estimate.
    grade: useAi ? 0.5 : input.ownGrade,
    grade_source: useAi ? 'ai' : input.certified ? 'certified' : 'owner',
    ai_grade_id: input.aiGradeId,
    value_cents: toCents(input.value),
    paid_cents: toCents(input.paid),
    photo_front: own(input.photos.front),
    photo_back: own(input.photos.back),
    photo_spine: own(input.photos.spine),
  })
  if (error) {
    console.error('addBook failed', error)
    return { error: 'The book could not be saved. Try again.' }
  }
  // Now that the member owns it, it comes off their wishlist.
  await supabase.from('wishlist').delete().eq('owner_id', userId).eq('title_key', titleKey(title)).eq('issue', issue)
  refresh()
  return { error: null }
}
