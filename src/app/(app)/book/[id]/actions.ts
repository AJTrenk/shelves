'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { isAdmin } from '@/lib/admin'
import { matchCorrection, matchTitles } from '@/lib/share-facts'
import { stillFilled, type Filled } from '@/lib/shared-facts'
import { PHOTO_TYPES, runAiGrade } from '@/lib/ai-grade'
import { requireUser } from '@/lib/auth'
import { CONDITIONS, conditionOf, isOnScale, tidyMarks, toCents, toDate, tidyPublisher } from '@/lib/books'
import { AI_GRADING } from '@/lib/features'
import { issueKey, titleKey } from '@/lib/series'
import { PHOTO_BUCKET, photoUrl } from '@/lib/env'
import type { Photo } from '@/lib/grading'
import { createAdminClient } from '@/lib/supabase/server'

// Each action checks the login itself, and the database only lets a member
// change their own books, so a book id from someone else changes nothing.

const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim()

async function update(id: string, changes: Record<string, unknown>, done: string) {
  const { supabase, userId } = await requireUser()
  const { error } = await supabase.from('books').update(changes).eq('id', id).eq('owner_id', userId)
  if (error) console.error('Book update failed', error)
  redirect(`/book/${id}?${error ? 'error=save' : `saved=${done}`}`)
}

export async function saveDetails(id: string, form: FormData) {
  const title = str(form, 'title').slice(0, 120)
  if (!title) redirect(`/book/${id}?error=title`)
  const year = parseInt(str(form, 'year'), 10)
  const issue = str(form, 'issue').replace(/^#/, '').slice(0, 12) || '1'
  const facts = {
    year: year >= 1900 && year <= 2100 ? year : null,
    publisher: tidyPublisher(str(form, 'publisher')) || null,
    cover_price_cents: Math.min(toCents(form.get('cover_price')), 100_000) || null,
    variant: str(form, 'variant').slice(0, 60) || null,
  }
  const comic = { id, title_key: titleKey(title), issue_key: issueKey(issue) }
  const { supabase, userId } = await requireUser()
  const { data: before } = await supabase.from('books').select('year, publisher, cover_price_cents, variant, catalog_filled').eq('id', id).eq('owner_id', userId).maybeSingle()
  const { error } = await supabase
    .from('books')
    .update({
      title,
      issue,
      title_key: comic.title_key,
      issue_key: comic.issue_key,
      bought_on: toDate(form.get('bought')),
      ...facts,
      ...tidyMarks({ signature: form.get('signature'), signedBy: form.get('signed_by'), remarked: form.get('remarked'), remarkBy: form.get('remark_by') }),
      note: str(form, 'note').slice(0, 280) || null,
      box: str(form, 'box').replace(/\s+/g, ' ').slice(0, 40) || null,
      filed_under: str(form, 'filed_under').replace(/\s+/g, ' ').slice(0, 40) || null,
      value_cents: toCents(form.get('value')),
      paid_cents: toCents(form.get('paid')),
      // A year, publisher or cover price the member has now typed is theirs, not one Longbox filled in.
      ...(before ? { catalog_filled: stillFilled(before as Filled, facts) } : {}),
    })
    .eq('id', id)
    .eq('owner_id', userId)
  if (error) {
    console.error('Book update failed', error)
    redirect(`/book/${id}?error=save`)
  }
  // The year, publisher and cover price are the same for every copy of a comic, so other members'
  // copies are matched to them. A member's edit only fills blanks, once the answer has gone back.
  // An admin's is a correction: the other copies follow it, and the admin is told how many.
  let matched = 0
  if (before && str(form, 'match') && (await isAdmin(userId))) matched = await matchCorrection(comic, before as Filled, facts)
  else after(() => matchTitles([comic.title_key]))
  redirect(`/book/${id}?saved=details${matched ? `&matched=${matched}` : ''}`)
}

/**
 * Saves a book's condition: one of the five, the grade on a grading company's
 * case, or nothing. Choosing the condition a book already reads as changes
 * nothing, so the exact number kept underneath is not thrown away by a save.
 */
export async function saveGrade(id: string, form: FormData) {
  if (str(form, 'cgc')) {
    const grade = Number(str(form, 'cgc_grade'))
    if (!str(form, 'cgc_grade') || !isOnScale(grade)) redirect(`/book/${id}?error=grade`)
    return update(id, { grade, grade_source: 'certified' }, 'grade')
  }
  const picked = CONDITIONS.find((c) => c.id === str(form, 'condition'))
  if (!picked) return update(id, { grade: null, grade_source: null }, 'grade')
  const { supabase, userId } = await requireUser()
  const { data: now } = await supabase.from('books').select('grade, grade_source').eq('id', id).eq('owner_id', userId).maybeSingle()
  if (now && now.grade !== null && now.grade_source !== 'certified' && conditionOf(Number(now.grade)).id === picked.id) redirect(`/book/${id}?saved=grade`)
  await update(id, { grade: picked.grade, grade_source: 'owner' }, 'grade')
}

/**
 * Gets an AI estimate for a book that is already saved, from the photos stored
 * with it, and sets the book's grade from it. Uses one of the member's monthly
 * AI grades, exactly as grading while adding a book does.
 */
export async function aiGradeBook(id: string) {
  const { supabase, userId } = await requireUser()
  const back = (note: string) => redirect(`/book/${id}?${note}`)

  // AI grade estimates are switched off for now (see lib/features).
  if (!AI_GRADING) back('error=save')
  const admin = createAdminClient()
  if (!admin || !process.env.ANTHROPIC_API_KEY) back('error=ai_not_configured')

  const { data: book, error: readError } = await supabase
    .from('books')
    .select('title, issue, publisher, year, photo_front, photo_back, photo_spine')
    .eq('id', id)
    .eq('owner_id', userId)
    .maybeSingle()
  if (readError || !book) back('error=save')
  if (!book!.photo_front) back('error=ai_no_front')

  // The same photos the member took when they added the book.
  const photos: Photo[] = []
  for (const label of ['front', 'back', 'spine'] as const) {
    const path = book![`photo_${label}`] as string | null
    if (!path) continue
    const { data: blob, error } = await supabase.storage.from(PHOTO_BUCKET).download(path)
    if (error || !blob) {
      console.error('Photo download failed', path, error)
      if (label === 'front') back('error=ai_photo')
      continue
    }
    const type = PHOTO_TYPES.includes(blob.type) ? blob.type : 'image/jpeg'
    photos.push({ label, file: new File([blob], `${label}.jpg`, { type }) })
  }

  const known = { title: book!.title, issue: book!.issue, publisher: book!.publisher ?? '', year: book!.year ? String(book!.year) : '' }
  const attempt = await runAiGrade(admin!, userId, photos, known)
  if (!attempt.ok) back(`error=ai_${attempt.code}`)

  // Pointing the book at the estimate is all it takes: the database fills in the grade, range and defects from it.
  const { error } = await supabase
    .from('books')
    .update({ ai_grade_id: (attempt as { id: string }).id, grade_source: 'ai' })
    .eq('id', id)
    .eq('owner_id', userId)
  if (error) console.error('Attaching the AI estimate failed', error)
  back(error ? 'error=save' : 'saved=ai')
}

/** Goes back to the AI estimate; the database refills the grade from it. */
export async function restoreAiGrade(id: string) {
  if (!AI_GRADING) redirect(`/book/${id}?error=save`)
  await update(id, { grade_source: 'ai' }, 'grade')
}

export async function saveListing(id: string, form: FormData) {
  const forSale = Boolean(form.get('for_sale'))
  const ask = toCents(form.get('ask'))
  if (forSale && ask < 100) redirect(`/book/${id}?error=price`)
  await update(id, { for_sale: forSale, ask_cents: forSale ? ask : null, for_trade: Boolean(form.get('for_trade')) }, 'listing')
}

export async function removeBook(id: string) {
  const { supabase, userId } = await requireUser()
  const { data: gone, error } = await supabase
    .from('books')
    .delete()
    .eq('id', id)
    .eq('owner_id', userId)
    .select('photo_front, photo_back, photo_spine')
    .maybeSingle()
  if (error) {
    console.error('Book removal failed', error)
    redirect(`/book/${id}?error=save`)
  }
  const photos = [gone?.photo_front, gone?.photo_back, gone?.photo_spine].filter((p): p is string => Boolean(p))
  if (photos.length) await supabase.storage.from(PHOTO_BUCKET).remove(photos)
  redirect('/shelf')
}

/** The member sold the book: record the price and take it out of their collection. */
export async function sellBook(id: string, form: FormData) {
  const { supabase } = await requireUser()
  const cents = toCents(form.get('sold'))
  if (cents < 100) redirect(`/book/${id}?error=sold`)
  const { data, error } = await supabase.rpc('record_sale', { p_book: id, p_cents: cents, p_on: toDate(form.get('sold_on')) })
  if (error) {
    console.error('record_sale failed', error)
    redirect(`/book/${id}?error=save`)
  }
  const gone = (Array.isArray(data) ? data[0] : data) as Record<string, string | null> | null
  const photos = [gone?.photo_front, gone?.photo_back, gone?.photo_spine].filter((p): p is string => Boolean(p))
  if (photos.length) await supabase.storage.from(PHOTO_BUCKET).remove(photos)
  redirect('/shelf')
}

/**
 * Sets one of a book's photos to a file the member has just uploaded: a turned
 * copy of the old one, a replacement, or a photo for a slot that had none. The
 * old file, if there was one, is removed.
 */
export async function replacePhoto(id: string, slot: 'front' | 'back' | 'spine', path: string): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()
  const column = ({ front: 'photo_front', back: 'photo_back', spine: 'photo_spine' } as const)[slot]
  // A photo only counts if it sits in this member's own folder.
  if (!column || !/^[0-9a-f-]{36}$/i.test(id) || !new RegExp(`^${userId}/[0-9a-f-]{36}-${slot}\\.jpg$`, 'i').test(path)) return { error: 'bad request' }
  const { data: before } = await supabase.from('books').select(column).eq('id', id).eq('owner_id', userId).maybeSingle()
  if (!before) return { error: 'no book' }
  const old = (before as Record<string, string | null>)[column]
  const { error } = await supabase.from('books').update({ [column]: path }).eq('id', id).eq('owner_id', userId)
  if (error) {
    console.error('replacePhoto failed', error)
    return { error: 'not saved' }
  }
  if (old && old !== path) await supabase.storage.from(PHOTO_BUCKET).remove([old])
  refresh()
  return { error: null }
}

/** The most copies that can be added to a book in one go. */
const MORE_COPIES = 24

/**
 * "I have 4 of these": adds more copies of a book already in the collection.
 * Each is a book of its own with the same title, issue, publisher, year,
 * variant, cover price, what was paid and the front cover photo. A grade the
 * member set themselves is carried over; an AI or certified grade belongs to
 * the one copy that was looked at, so those copies are saved ungraded. A
 * signature, a remark, the back and spine photos and a listing stay with the
 * original.
 */
export async function addCopies(id: string, form: FormData) {
  const { supabase, userId } = await requireUser()
  const more = Math.min(Math.max(Math.trunc(Number(form.get('more')) || 0), 0), MORE_COPIES)
  if (more < 1) redirect(`/book/${id}?error=copies#copies`)
  const { data: b } = await supabase
    .from('books')
    .select('title, issue, title_key, issue_key, publisher, year, variant, cover_price_cents, paid_cents, value_cents, bought_on, grade, grade_source, photo_front')
    .eq('id', id)
    .eq('owner_id', userId)
    .maybeSingle()
  if (!b) redirect('/shelf')

  // Every copy gets its own file of the cover photo, so removing one copy never takes another's picture.
  const fronts: (string | null)[] = Array.from({ length: more }, () => null)
  if (b.photo_front) {
    try {
      const response = await fetch(photoUrl(b.photo_front)!, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
      if (response.ok) {
        const picture = await response.arrayBuffer()
        const type = response.headers.get('content-type')?.startsWith('image/') ? response.headers.get('content-type')! : 'image/jpeg'
        const batch = crypto.randomUUID()
        for (let i = 0; i < more; i++) {
          const path = `${userId}/${batch}-front-copy${i + 1}.jpg`
          const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, picture, { contentType: type })
          if (error) break
          fronts[i] = path
        }
      }
    } catch (problem) {
      // The copies are still worth saving without their picture.
      console.error('Copying the cover photo failed', problem)
    }
  }

  const own = b.grade_source === 'owner'
  const { error } = await supabase.from('books').insert(
    fronts.map((front) => ({
      owner_id: userId,
      title: b.title,
      issue: b.issue,
      title_key: b.title_key ?? titleKey(b.title),
      issue_key: b.issue_key ?? issueKey(b.issue),
      publisher: b.publisher,
      year: b.year,
      variant: b.variant,
      cover_price_cents: b.cover_price_cents,
      paid_cents: b.paid_cents,
      value_cents: b.value_cents,
      bought_on: b.bought_on,
      grade: own ? b.grade : null,
      grade_source: own ? 'owner' : null,
      photo_front: front,
    })),
  )
  if (error) {
    console.error('addCopies failed', error)
    const made = fronts.filter((f): f is string => Boolean(f))
    if (made.length) await supabase.storage.from(PHOTO_BUCKET).remove(made)
    redirect(`/book/${id}?error=save#copies`)
  }
  redirect(`/book/${id}?saved=copies#copies`)
}
