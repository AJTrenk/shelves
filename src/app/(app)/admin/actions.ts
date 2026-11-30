'use server'

import Anthropic from '@anthropic-ai/sdk'
import { requireAdmin } from '@/lib/admin'
import { PHOTO_TYPES } from '@/lib/ai-grade'
import { readCover } from '@/lib/cover-reading'
import { PHOTO_BUCKET } from '@/lib/env'

export type RescanResult = { scanned: number; found: number; left: number; error: string | null }

const BATCH = 8

/** The books whose cover has not been checked for a price yet: they have a front photo and no cover price. */
function unchecked<T extends { is: (column: string, value: null) => T; not: (column: string, operator: string, value: null) => T }>(query: T) {
  return query.is('cover_price_cents', null).is('cover_price_checked_at', null).not('photo_front', 'is', null)
}

/**
 * Reads the cover price off the saved photos of a few books that do not have
 * one, across every collection. The admin page calls it again and again until
 * nothing is left. Each book is looked at once: one with no readable price is
 * marked as checked and not read again. Admins only, and the reads are not
 * taken from any member's monthly allowance.
 */
export async function rescanCovers(): Promise<RescanResult> {
  const { admin, userId } = await requireAdmin()
  const none = { scanned: 0, found: 0, left: 0 }
  if (!process.env.ANTHROPIC_API_KEY) return { ...none, error: 'Reading covers is not switched on.' }

  const { data, error } = await unchecked(admin.from('books').select('id, photo_front')).order('created_at').limit(BATCH)
  if (error) {
    console.error('rescanCovers: listing books failed', error)
    return { ...none, error: 'The list of books could not be read. Try again.' }
  }
  const books = data as { id: string; photo_front: string }[]

  let found = 0, scanned = 0, busy = false
  await Promise.all(
    books.map(async (book) => {
      try {
        const { data: blob, error: missing } = await admin.storage.from(PHOTO_BUCKET).download(book.photo_front)
        let price: number | null = null
        if (!missing && blob) {
          const type = PHOTO_TYPES.includes(blob.type) ? blob.type : 'image/jpeg'
          const { outcome, usage, model } = await readCover(new File([blob], 'front.jpg', { type }))
          price = outcome.ok ? outcome.identified.coverPriceCents : null
          // Kept under the admin's name, so the cost shows on the dashboard without using a member's allowance.
          await admin.from('cover_reads').insert({ user_id: userId, model, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens })
        }
        // A photo that is gone, or shows no price, is marked too: reading it again would find the same.
        await admin
          .from('books')
          .update({ cover_price_checked_at: new Date().toISOString(), ...(price ? { cover_price_cents: price } : {}) })
          .eq('id', book.id)
          .is('cover_price_cents', null)
        scanned++
        if (price) found++
      } catch (problem) {
        // The request itself failed. Leave the book unmarked so the next run tries it again.
        if (problem instanceof Anthropic.RateLimitError) busy = true
        console.error('rescanCovers: reading a cover failed', book.id, problem)
      }
    }),
  )

  const { count } = await unchecked(admin.from('books').select('id', { count: 'exact', head: true }))
  const left = count ?? 0
  const failed = books.length > 0 && scanned === 0
  return {
    scanned,
    found,
    left,
    error: busy ? 'Claude is busy. Wait a minute, then press the button again.' : failed ? 'The covers could not be read just now. Try again in a minute.' : null,
  }
}
