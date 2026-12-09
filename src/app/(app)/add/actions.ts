'use server'

import { refresh } from 'next/cache'
import { after } from 'next/server'
import { requireUser } from '@/lib/auth'
import { autoMatch } from '@/lib/auto-match'
import { isOnScale, tidyMarks, toCents, toDate, tidyPublisher, type SignatureKind } from '@/lib/books'
import { issueKey, titleKey } from '@/lib/series'

export type NewBook = {
  title: string
  issue: string
  publisher: string
  /** Which variant cover, or blank for the regular cover. */
  variant: string
  /** Null when the book is not signed. */
  signature: SignatureKind | null
  signedBy: string
  remarked: boolean
  remarkBy: string
  year: string
  /** What the comic sold for new, in dollars, or blank. */
  coverPrice: string
  value: string
  paid: string
  boughtOn: string
  /** 'later' saves the book ungraded, 'ai' uses the estimate in `aiGradeId`, 'own' uses `ownGrade`. */
  grading: 'later' | 'ai' | 'own'
  ownGrade: number | null
  certified: boolean
  aiGradeId: string | null
  photos: { front: string | null; back: string | null; spine: string | null }
  /** How many copies of this book to add. Each is saved as its own book. */
  copies?: number
  /** A front cover photo for each copy after the first, so every copy shows its cover. */
  extraFronts?: string[]
}

/** The most copies of one book that can be added in one go. */
const MAX_COPIES = 25

/** Saves a book to the member's collection. `error` is a message to show, or null when the book was saved. */
export async function addBook(input: NewBook): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()

  const title = input.title.trim().slice(0, 120)
  if (!title) return { error: 'Add a title first.' }
  const year = parseInt(input.year, 10)
  const useAi = input.grading === 'ai'
  const useOwn = input.grading === 'own'
  if (useAi && !input.aiGradeId) return { error: 'Run Identify and grade first, or pick another grade option.' }
  if (useOwn && (input.ownGrade === null || !isOnScale(input.ownGrade))) return { error: 'Pick a grade from the list.' }

  // A photo path only counts if it sits in this member's own folder.
  const own = (path: string | null) => (path && path.startsWith(`${userId}/`) ? path : null)

  const issue = input.issue.trim().replace(/^#/, '').slice(0, 12) || '1'
  const copies = Math.min(Math.max(Math.trunc(Number(input.copies) || 1), 1), MAX_COPIES)
  const book = {
    owner_id: userId,
    title,
    issue,
    title_key: titleKey(title),
    issue_key: issueKey(issue),
    bought_on: toDate(input.boughtOn),
    cover_price_cents: Math.min(toCents(input.coverPrice), 100_000) || null,
    publisher: tidyPublisher(input.publisher) || null,
    variant: input.variant.trim().slice(0, 60) || null,
    ...tidyMarks(input),
    year: year >= 1900 && year <= 2100 ? year : null,
    // For an AI grade the database fills in the real numbers from the estimate.
    grade: useAi ? 0.5 : useOwn ? input.ownGrade : null,
    grade_source: useAi ? 'ai' : useOwn ? (input.certified ? 'certified' : 'owner') : null,
    ai_grade_id: useAi ? input.aiGradeId : null,
    value_cents: toCents(input.value),
    paid_cents: toCents(input.paid),
    photo_front: own(input.photos.front),
    photo_back: own(input.photos.back),
    photo_spine: own(input.photos.spine),
  }
  // The other copies carry the same details, each as a book of its own. An AI
  // estimate is of the one copy in the photos, so the others are saved ungraded;
  // the back and spine photos stay with the photographed copy too.
  const others = Array.from({ length: copies - 1 }, (_, i) => ({
    ...book,
    ...(useAi ? { grade: null, grade_source: null, ai_grade_id: null } : {}),
    photo_front: own(input.extraFronts?.[i] ?? null),
    photo_back: null,
    photo_spine: null,
  }))
  const { error } = await supabase.from('books').insert(others.length ? [book, ...others] : book)
  if (error) {
    console.error('addBook failed', error)
    return { error: 'The book could not be saved. Try again.' }
  }
  // Now that the member owns it, it comes off their wishlist.
  await supabase.from('wishlist').delete().eq('owner_id', userId).eq('title_key', titleKey(title)).eq('issue', issue)
  // Once the answer has gone back to the member, try to match the book's series to the
  // catalog, so its missing issues are waiting on the Series page. Never holds up the save.
  after(async () => {
    try {
      await autoMatch(supabase, userId, titleKey(title))
    } catch (problem) {
      console.error('Automatic catalog match failed', problem)
    }
  })
  refresh()
  return { error: null }
}
