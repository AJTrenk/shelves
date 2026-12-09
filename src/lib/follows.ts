import type { SupabaseClient } from '@supabase/supabase-js'
import { money } from '@/lib/books'

/** A listing a member follows, with the asking price as it stood when they followed. */
export type Follow = { book_id: string; title: string; issue: string; ask_cents: number | null; for_trade: boolean; created_at: string }

/** What has happened to a followed listing. `good` is news the follower wants: a lower price, a price where there was none. */
export type FollowChange = { good: boolean; text: string }

/** A member follows at most this many listings. */
export const FOLLOW_LIMIT = 300

export async function loadFollows(supabase: SupabaseClient, userId: string): Promise<Follow[]> {
  const { data, error } = await supabase
    .from('listing_follows')
    .select('book_id, title, issue, ask_cents, for_trade, created_at')
    .eq('follower_id', userId)
    .order('created_at', { ascending: false })
    .limit(FOLLOW_LIMIT)
  if (error) {
    console.error('Followed listings could not be loaded', error)
    return []
  }
  return data as Follow[]
}

/**
 * What changed on a listing since the member followed it, or null when it
 * stands as it did. `now` is null once the listing has come down.
 */
export function followChange(f: Pick<Follow, 'ask_cents' | 'for_trade'>, now: { ask_cents: number | null; for_trade: boolean } | null): FollowChange | null {
  if (!now) return { good: false, text: 'No longer listed' }
  const was = f.ask_cents
  const is = now.ask_cents
  if (was && is && is < was) return { good: true, text: `Price dropped ${money(was - is)}, was ${money(was)}` }
  if (was && is && is > was) return { good: false, text: `Price went up ${money(is - was)}, was ${money(was)}` }
  if (!was && is) return { good: true, text: `Now for sale at ${money(is)}` }
  if (was && !is) return { good: false, text: `No longer for sale, trade only. Was ${money(was)}` }
  if (!f.for_trade && now.for_trade) return { good: true, text: 'Now open to trades' }
  if (f.for_trade && !now.for_trade) return { good: false, text: 'No longer open to trades' }
  return null
}

/**
 * The followed listings that have come down: sold, removed or taken off sale.
 * `listed` holds the listings the page already loaded; a follow outside that
 * set is checked before it is called gone, in case the page did not load every listing.
 */
export async function goneFollows(supabase: SupabaseClient, follows: Follow[], listed: Set<string>): Promise<Follow[]> {
  const unseen = follows.filter((f) => !listed.has(f.book_id))
  if (!unseen.length) return []
  const { data, error } = await supabase.from('listings').select('id').in('id', unseen.map((f) => f.book_id))
  // Better to say nothing than to tell a member a listing has gone when it could not be checked.
  if (error) return []
  const still = new Set((data ?? []).map((l) => l.id as string))
  return unseen.filter((f) => !still.has(f.book_id))
}
