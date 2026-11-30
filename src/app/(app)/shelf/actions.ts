'use server'

import { refresh } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { toCents } from '@/lib/books'

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id)

/**
 * Lists one of the member's books for sale, or changes its asking price,
 * straight from the collection page. `error` is a message to show, or null.
 */
export async function quickList(id: string, ask: string): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()
  const cents = toCents(ask)
  if (cents < 100) return { error: 'Enter a price of $1.00 or more.' }
  if (!isId(id)) return { error: 'That book could not be listed. Try again.' }
  const { data, error } = await supabase
    .from('books')
    .update({ for_sale: true, ask_cents: cents })
    .eq('id', id)
    .eq('owner_id', userId)
    .select('id')
    .maybeSingle()
  if (error || !data) {
    if (error) console.error('quickList failed', error)
    return { error: 'That book could not be listed. Try again.' }
  }
  refresh()
  return { error: null }
}

/**
 * Takes a book off sale. A book also offered for trade stays offered for trade,
 * unless `tradeToo` is set: the Marketplace uses that to take a listing down
 * altogether.
 */
export async function quickUnlist(id: string, tradeToo = false): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()
  if (!isId(id)) return { error: 'That book could not be changed. Try again.' }
  const { error } = await supabase
    .from('books')
    .update({ for_sale: false, ask_cents: null, ...(tradeToo ? { for_trade: false } : {}) })
    .eq('id', id)
    .eq('owner_id', userId)
  if (error) {
    console.error('quickUnlist failed', error)
    return { error: 'That book could not be changed. Try again.' }
  }
  refresh()
  return { error: null }
}
