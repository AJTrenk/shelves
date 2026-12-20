'use server'

import { refresh } from 'next/cache'
import { randomUUID } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import sharp from 'sharp'
import { requireAdmin } from '@/lib/admin'
import { PHOTO_TYPES } from '@/lib/ai-grade'
import { readCover } from '@/lib/cover-reading'
import { PHOTO_BUCKET } from '@/lib/env'
import { fillBlanksEverywhere } from '@/lib/share-facts'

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

/**
 * Looks at the saved front cover photo of a few books and stands up any that
 * are lying on their side or upside down, across every collection. Claude
 * says which way is up; the photo is turned here and saved as a new file in
 * the member's own folder. Each book is looked at once. While it is looking,
 * it also fills in a cover price that is missing. Admins only.
 */
export async function fixPhotos(): Promise<RescanResult> {
  const { admin, userId } = await requireAdmin()
  const none = { scanned: 0, found: 0, left: 0 }
  if (!process.env.ANTHROPIC_API_KEY) return { ...none, error: 'Reading covers is not switched on.' }
  const todo = () => admin.from('books')

  const { data, error } = await todo().select('id, owner_id, photo_front, cover_price_cents').is('photo_checked_at', null).not('photo_front', 'is', null).order('created_at').limit(6)
  if (error) {
    console.error('fixPhotos: listing books failed', error)
    return { ...none, error: 'The list of books could not be read. Try again.' }
  }
  const books = data as { id: string; owner_id: string; photo_front: string; cover_price_cents: number | null }[]

  let found = 0, scanned = 0, busy = false
  await Promise.all(
    books.map(async (book) => {
      try {
        const now = new Date().toISOString()
        const changes: Record<string, unknown> = { photo_checked_at: now }
        const { data: blob, error: missing } = await admin.storage.from(PHOTO_BUCKET).download(book.photo_front)
        let stale: string | null = null
        if (!missing && blob) {
          const type = PHOTO_TYPES.includes(blob.type) ? blob.type : 'image/jpeg'
          const { outcome, usage, model } = await readCover(new File([blob], 'front.jpg', { type }))
          await admin.from('cover_reads').insert({ user_id: userId, model, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens })
          if (outcome.ok) {
            const turns = outcome.identified.turns ?? 0
            if (turns) {
              const upright = await sharp(Buffer.from(await blob.arrayBuffer())).rotate(turns * 90).jpeg({ quality: 88 }).toBuffer()
              const path = `${book.owner_id}/${randomUUID()}-front.jpg`
              const { error: notSaved } = await admin.storage.from(PHOTO_BUCKET).upload(path, upright, { contentType: 'image/jpeg' })
              if (notSaved) throw notSaved
              changes.photo_front = path
              stale = book.photo_front
            }
            if (book.cover_price_cents === null) {
              changes.cover_price_checked_at = now
              if (outcome.identified.coverPriceCents) changes.cover_price_cents = outcome.identified.coverPriceCents
            }
          }
        }
        // Only if the book still has the photo that was looked at: the member may have changed it meanwhile.
        const { data: saved } = await todo().update(changes).eq('id', book.id).eq('photo_front', book.photo_front).select('id').maybeSingle()
        if (saved && stale) await admin.storage.from(PHOTO_BUCKET).remove([stale])
        if (!saved && changes.photo_front) await admin.storage.from(PHOTO_BUCKET).remove([changes.photo_front as string])
        scanned++
        if (saved && stale) found++
      } catch (problem) {
        if (problem instanceof Anthropic.RateLimitError) busy = true
        console.error('fixPhotos: a cover could not be checked', book.id, problem)
      }
    }),
  )

  const { count } = await todo().select('id', { count: 'exact', head: true }).is('photo_checked_at', null).not('photo_front', 'is', null)
  const failed = books.length > 0 && scanned === 0
  return {
    scanned,
    found,
    left: count ?? 0,
    error: busy ? 'Claude is busy. Wait a minute, then press the button again.' : failed ? 'The photos could not be checked just now. Try again in a minute.' : null,
  }
}

/** Marks a member's problem report as dealt with. Admins only. */
export async function closeReport(id: string) {
  const { admin } = await requireAdmin()
  const { error } = await admin.from('issue_reports').update({ status: 'done', done_at: new Date().toISOString() }).eq('id', id)
  if (error) console.error('closeReport failed', error)
  refresh()
}

/** Puts a report back in the queue. Admins only. */
export async function reopenReport(id: string) {
  const { admin } = await requireAdmin()
  const { error } = await admin.from('issue_reports').update({ status: 'open', done_at: null }).eq('id', id)
  if (error) console.error('reopenReport failed', error)
  refresh()
}

export type MatchStep = { filled: number; left: number; error: string | null }

/**
 * Fills in blank years, publishers and cover prices across every collection,
 * from what other members' copies of the same comic say. Blanks only: nothing
 * a member typed is changed. The admin page calls it again and again until
 * nothing is left. Admins only.
 */
export async function matchAllCopies(): Promise<MatchStep> {
  const { admin } = await requireAdmin()
  try {
    return { ...(await fillBlanksEverywhere(admin, 150)), error: null }
  } catch (problem) {
    console.error('matchAllCopies failed', problem)
    return { filled: 0, left: 0, error: 'That stopped part way. Press the button to carry on.' }
  }
}
