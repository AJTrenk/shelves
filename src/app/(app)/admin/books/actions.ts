'use server'

import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin'
import { toCents } from '@/lib/books'

/**
 * Sets the Longbox recommended price for one member's copy, or clears it when
 * the box is left blank. Admins only: everyone else gets "page not found".
 */
export async function setLongboxPrice(bookId: string, form: FormData) {
  const { admin, userId } = await requireAdmin()
  const back = String(form.get('back') ?? '')
  // Only ever return to the admin book list, never to an address a form made up.
  const target = /^\/admin\/books(\?[\w=&%.+-]*)?$/.test(back) ? back : '/admin/books'
  const cents = Math.min(toCents(form.get('price')), 1_000_000_000)

  let failed = !/^[0-9a-f-]{36}$/i.test(bookId)
  if (!failed) {
    const { error } = cents
      ? await admin.from('book_prices').upsert({ book_id: bookId, cents, set_by: userId, set_at: new Date().toISOString() })
      : await admin.from('book_prices').delete().eq('book_id', bookId)
    if (error) console.error('setLongboxPrice failed', error)
    failed = Boolean(error)
  }
  const mark = `${target.includes('?') ? '&' : '?'}${failed ? 'error=price' : `priced=${bookId}`}`
  redirect(target + mark)
}
