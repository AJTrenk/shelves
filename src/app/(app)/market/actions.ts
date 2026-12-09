'use server'

import { refresh } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { FOLLOW_LIMIT } from '@/lib/follows'

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id)

/**
 * Follows another member's listing. Longbox keeps the asking price as it is
 * now, so it can show the follower when it changes. `error` is a message to
 * show, or null.
 */
export async function followListing(id: string): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()
  if (!isId(id)) return { error: 'That listing could not be followed. Try again.' }
  const [{ data: listing }, { count }] = await Promise.all([
    supabase.from('listings').select('id, owner_id, title, issue, ask_cents, for_trade').eq('id', id).limit(1).maybeSingle(),
    supabase.from('listing_follows').select('book_id', { count: 'exact', head: true }).eq('follower_id', userId),
  ])
  if (!listing) return { error: 'That listing has been taken down.' }
  if (listing.owner_id === userId) return { error: 'That is your own listing.' }
  if ((count ?? 0) >= FOLLOW_LIMIT) return { error: `You follow ${FOLLOW_LIMIT} listings, which is the most you can. Stop following one first.` }
  const { error } = await supabase.from('listing_follows').insert({
    follower_id: userId,
    book_id: id,
    title: String(listing.title).slice(0, 120),
    issue: String(listing.issue).slice(0, 12),
    ask_cents: listing.ask_cents,
    for_trade: listing.for_trade,
  })
  // Following a listing twice is not a mistake worth reporting.
  if (error && error.code !== '23505') {
    console.error('followListing failed', error)
    return { error: 'That listing could not be followed. Try again.' }
  }
  refresh()
  return { error: null }
}

export async function unfollowListing(id: string): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()
  if (!isId(id)) return { error: 'That did not go through. Try again.' }
  const { error } = await supabase.from('listing_follows').delete().eq('follower_id', userId).eq('book_id', id)
  if (error) {
    console.error('unfollowListing failed', error)
    return { error: 'That did not go through. Try again.' }
  }
  refresh()
  return { error: null }
}

/** The same, for a plain form button: used for listings that have come down. */
export async function stopFollowing(id: string) {
  await unfollowListing(id)
}
