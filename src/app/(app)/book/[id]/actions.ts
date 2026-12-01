'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { PHOTO_TYPES, runAiGrade } from '@/lib/ai-grade'
import { requireUser } from '@/lib/auth'
import { isOnScale, tidyMarks, toCents, toDate, tidyPublisher } from '@/lib/books'
import { issueKey, titleKey } from '@/lib/series'
import { PHOTO_BUCKET } from '@/lib/env'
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
  await update(
    id,
    {
      title,
      issue,
      title_key: titleKey(title),
      issue_key: issueKey(issue),
      bought_on: toDate(form.get('bought')),
      cover_price_cents: Math.min(toCents(form.get('cover_price')), 100_000) || null,
      publisher: tidyPublisher(str(form, 'publisher')) || null,
      variant: str(form, 'variant').slice(0, 60) || null,
      ...tidyMarks({ signature: form.get('signature'), signedBy: form.get('signed_by'), remarked: form.get('remarked'), remarkBy: form.get('remark_by') }),
      year: year >= 1900 && year <= 2100 ? year : null,
      note: str(form, 'note').slice(0, 280) || null,
      value_cents: toCents(form.get('value')),
      paid_cents: toCents(form.get('paid')),
    },
    'details',
  )
}

export async function saveGrade(id: string, form: FormData) {
  const grade = Number(form.get('grade'))
  if (!isOnScale(grade)) redirect(`/book/${id}?error=grade`)
  await update(id, { grade, grade_source: form.get('certified') ? 'certified' : 'owner' }, 'grade')
}

/**
 * Gets an AI estimate for a book that is already saved, from the photos stored
 * with it, and sets the book's grade from it. Uses one of the member's monthly
 * AI grades, exactly as grading while adding a book does.
 */
export async function aiGradeBook(id: string) {
  const { supabase, userId } = await requireUser()
  const back = (note: string) => redirect(`/book/${id}?${note}`)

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
