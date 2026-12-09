import type { SupabaseClient } from '@supabase/supabase-js'
import { money } from '@/lib/books'

export type OfferStatus = 'open' | 'countered' | 'accepted' | 'declined' | 'withdrawn'

/** One buyer's offer on one listed book, with where it stands. */
export type Offer = {
  id: string
  book_id: string
  seller_id: string
  buyer_id: string
  title: string
  issue: string
  /** The asking price when the offer was first made. */
  ask_cents: number | null
  /** The buyer's offer. */
  amount_cents: number
  /** The seller's price in answer, while the offer is countered. */
  counter_cents: number | null
  status: OfferStatus
  last_by: string
  buyer_seen_at: string | null
  seller_seen_at: string | null
  created_at: string
  updated_at: string
}

export const OFFER_COLUMNS = 'id, book_id, seller_id, buyer_id, title, issue, ask_cents, amount_cents, counter_cents, status, last_by, buyer_seen_at, seller_seen_at, created_at, updated_at'

/** Every offer the member has made or received, the latest activity first. */
export async function loadOffers(supabase: SupabaseClient, userId: string): Promise<Offer[]> {
  const { data, error } = await supabase
    .from('offers')
    .select(OFFER_COLUMNS)
    .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
    .order('updated_at', { ascending: false })
    .limit(300)
  if (error) {
    console.error('Offers could not be loaded', error)
    return []
  }
  return data as Offer[]
}

/** Something happened on the offer that this member has not looked at yet. */
export function isNewTo(o: Offer, me: string) {
  if (o.last_by === me) return false
  const seen = me === o.buyer_id ? o.buyer_seen_at : o.seller_seen_at
  return !seen || Date.parse(seen) < Date.parse(o.updated_at)
}

/** Whether the next move on the offer is this member's. */
export function waitsOn(o: Offer, me: string) {
  return (o.status === 'open' && me === o.seller_id) || (o.status === 'countered' && me === o.buyer_id)
}

/** Where an offer stands, in the words of the member looking at it. `them` is the other member's username. */
export function offerLine(o: Offer, me: string, them: string) {
  const buying = me === o.buyer_id
  const offer = money(o.amount_cents)
  switch (o.status) {
    case 'open':
      return buying ? `You offered ${offer}. Waiting for ${them}.` : `${them} offers ${offer}.`
    case 'countered':
      return buying ? `${them} came back at ${money(o.counter_cents ?? 0)}. You offered ${offer}.` : `You asked ${money(o.counter_cents ?? 0)} against their ${offer}. Waiting for ${them}.`
    case 'accepted':
      return `Agreed at ${offer}.`
    case 'declined':
      return buying ? `${them} declined ${offer}.` : `You declined ${offer}.`
    case 'withdrawn':
      return buying ? `You withdrew your offer of ${offer}.` : `${them} withdrew their offer of ${offer}.`
  }
}

/** The usernames of the given members, by id. */
export async function handlesOf(supabase: SupabaseClient, ids: string[]) {
  const names = new Map<string, string>()
  const wanted = [...new Set(ids)]
  if (!wanted.length) return names
  const { data } = await supabase.from('profiles').select('id, handle').in('id', wanted)
  for (const p of data ?? []) names.set(p.id as string, p.handle as string)
  return names
}
