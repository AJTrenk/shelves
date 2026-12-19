'use server'

import { refresh } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { isGroup, isSort } from '@/lib/arrange'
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

/**
 * Remembers how the member grouped and sorted their collection page, and whether
 * they hide the books they have for sale. Nothing is shown if it fails: it only
 * saves a click next time.
 */
export async function saveArrangement(group: string, sort: string, hideSale = false): Promise<void> {
  if (!isGroup(group) || !isSort(sort)) return
  const { supabase, userId } = await requireUser()
  const { error } = await supabase.from('member_details').upsert({ id: userId, shelf_group: group, shelf_sort: sort, shelf_hide_sale: hideSale === true })
  if (error) console.error('saveArrangement failed', error)
}

/** A box or character name as it is kept: single spaces, 40 characters at most; null for none. */
const label = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 40) || null : null)

/**
 * Puts the chosen books in a box, files them under a character or team, or
 * both. Null takes books out of their box, or hands the character back to
 * Longbox to work out from the title. Only the member's own books are touched.
 */
export async function organizeBooks(ids: string[], change: { box?: string | null; character?: string | null }): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()
  const mine = [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => typeof id === 'string' && isId(id)).slice(0, 20_000)
  const patch: { box?: string | null; filed_under?: string | null } = {}
  if (change && 'box' in change) patch.box = label(change.box)
  if (change && 'character' in change) patch.filed_under = label(change.character)
  if (!mine.length || !Object.keys(patch).length) return { error: 'Select at least one book first.' }
  // A request can only name so many books, so a large selection goes in parts.
  for (let i = 0; i < mine.length; i += 150) {
    const { error } = await supabase.from('books').update(patch).eq('owner_id', userId).in('id', mine.slice(i, i + 150))
    if (error) {
      console.error('organizeBooks failed', error)
      refresh()
      return { error: i ? 'Only some of the books were changed. Try again for the rest.' : 'Those books could not be changed. Try again.' }
    }
  }
  refresh()
  return { error: null }
}
