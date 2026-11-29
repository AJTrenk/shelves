'use server'

import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin'
import { toCents } from '@/lib/books'
import { PHOTO_BUCKET } from '@/lib/env'

// Only ever return to the admin book list, never to an address a form made up.
const backTo = (form: FormData) => {
  const back = String(form.get('back') ?? '')
  return /^\/admin\/books(\?[\w=&%.+-]*)?$/.test(back) ? back : '/admin/books'
}
const withMark = (target: string, mark: string) => `${target}${target.includes('?') ? '&' : '?'}${mark}`

/**
 * Sets the Longbox recommended price for one member's copy, or clears it when
 * the box is left blank. Admins only: everyone else gets "page not found".
 */
export async function setLongboxPrice(bookId: string, form: FormData) {
  const { admin, userId } = await requireAdmin()
  const target = backTo(form)
  const cents = Math.min(toCents(form.get('price')), 1_000_000_000)

  let failed = !/^[0-9a-f-]{36}$/i.test(bookId)
  if (!failed) {
    const { error } = cents
      ? await admin.from('book_prices').upsert({ book_id: bookId, cents, set_by: userId, set_at: new Date().toISOString() })
      : await admin.from('book_prices').delete().eq('book_id', bookId)
    if (error) console.error('setLongboxPrice failed', error)
    failed = Boolean(error)
  }
  redirect(withMark(target, failed ? 'error=price' : `priced=${bookId}`))
}

/**
 * Deletes one book from a member's collection, with its photos, its Longbox
 * price and its place in the price data. For entries made by mistake and
 * double entries. It cannot be undone. Admins only.
 */
export async function deleteBook(bookId: string, form: FormData) {
  const { admin } = await requireAdmin()
  const target = backTo(form)
  if (!/^[0-9a-f-]{36}$/i.test(bookId)) redirect(withMark(target, 'error=delete'))
  const { data: gone, error } = await admin
    .from('books')
    .delete()
    .eq('id', bookId)
    .select('title, issue, photo_front, photo_back, photo_spine')
    .maybeSingle()
  if (error || !gone) {
    if (error) console.error('Admin book delete failed', error)
    redirect(withMark(target, 'error=delete'))
  }
  const photos = [gone.photo_front, gone.photo_back, gone.photo_spine].filter((p): p is string => Boolean(p))
  if (photos.length) await admin.storage.from(PHOTO_BUCKET).remove(photos)
  redirect(withMark(target, `deleted=${encodeURIComponent(`${gone.title} #${gone.issue}`.slice(0, 140))}`))
}
