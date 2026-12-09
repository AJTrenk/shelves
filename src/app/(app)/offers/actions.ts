'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { toCents } from '@/lib/books'

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id)

/** The database's own words when it turns a request down are written for members; anything else gets a plain line. */
const KNOWN = /no longer listed|your own listing|\$1\.00 or more|already been accepted|not waiting on you|Write a message/
const why = (message: string | undefined) => (message && KNOWN.test(message) ? message : 'That did not go through. Try again.')

/** Sends an offer on a listed book, or changes the member's standing offer on it, then opens its thread. */
export async function makeOffer(bookId: string, from: 'listing' | 'thread', form: FormData) {
  const { supabase } = await requireUser()
  const thread = String(form.get('offer_id') ?? '')
  const back = (problem: string) => redirect(`${from === 'thread' && isId(thread) ? `/offers/${thread}` : `/market/${bookId}`}?error=${encodeURIComponent(problem)}`)
  if (!isId(bookId)) redirect('/market')
  const cents = toCents(form.get('amount'))
  if (cents < 100) back('Offer $1.00 or more.')
  const { data, error } = await supabase.rpc('make_offer', { p_book: bookId, p_cents: cents, p_note: String(form.get('note') ?? '').slice(0, 1000) })
  if (error || typeof data !== 'string') {
    if (error) console.error('make_offer failed', error)
    back(why(error?.message))
  }
  redirect(`/offers/${data}`)
}

/** Accept, decline, counter or withdraw. A counter takes its price from the form. */
export async function respondToOffer(offerId: string, action: 'accept' | 'decline' | 'counter' | 'withdraw', form: FormData) {
  const { supabase } = await requireUser()
  if (!isId(offerId)) redirect('/offers')
  const cents = action === 'counter' ? toCents(form.get('amount')) : null
  if (action === 'counter' && (cents ?? 0) < 100) redirect(`/offers/${offerId}?error=${encodeURIComponent('Name a price of $1.00 or more.')}`)
  const { error } = await supabase.rpc('offer_respond', { p_offer: offerId, p_action: action, p_cents: cents })
  if (error) {
    console.error('offer_respond failed', error)
    redirect(`/offers/${offerId}?error=${encodeURIComponent(why(error.message))}`)
  }
  redirect(`/offers/${offerId}`)
}

export async function sayOnOffer(offerId: string, form: FormData) {
  const { supabase } = await requireUser()
  if (!isId(offerId)) redirect('/offers')
  const body = String(form.get('body') ?? '').trim().slice(0, 1000)
  if (!body) redirect(`/offers/${offerId}?error=${encodeURIComponent('Write a message first.')}#messages`)
  const { error } = await supabase.rpc('offer_say', { p_offer: offerId, p_body: body })
  if (error) {
    console.error('offer_say failed', error)
    redirect(`/offers/${offerId}?error=${encodeURIComponent(why(error.message))}#messages`)
  }
  // The member stays where they are; the thread is read again with the new message in it.
  refresh()
}
