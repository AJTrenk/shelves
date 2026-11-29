'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { isOnScale, toCents, toDate, tidyPublisher } from '@/lib/books'
import { issueKey, titleKey } from '@/lib/series'
import { PHOTO_BUCKET } from '@/lib/env'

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
      publisher: tidyPublisher(str(form, 'publisher')) || null,
      variant: str(form, 'variant').slice(0, 60) || null,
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
