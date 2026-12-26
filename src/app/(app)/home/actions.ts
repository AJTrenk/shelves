'use server'

import { refresh } from 'next/cache'
import { after } from 'next/server'
import { requireUser } from '@/lib/auth'
import { matchThenFill } from '@/lib/catalog-fill'
import { FOLLOW_LIMIT } from '@/lib/character-follows'
import { tidyCharacter } from '@/lib/characters'
import { issueKey, titleKey } from '@/lib/series'

/**
 * "I bought it" on the release calendar: puts the new issue straight into the
 * member's collection, bought today. There is no photo, grade or price yet;
 * the member can open the book to add them.
 */
export async function boughtRelease(release: { title: string; issue: string; year: number | null }) {
  const { supabase, userId } = await requireUser()
  const title = String(release.title ?? '').trim().slice(0, 120)
  const issue = String(release.issue ?? '').trim().replace(/^#/, '').slice(0, 12)
  if (!title || !issue) return
  const year = Number(release.year)
  const key = titleKey(title)
  // Pressing twice, or on two devices, adds the issue once.
  const { data: have } = await supabase.from('books').select('id').eq('owner_id', userId).eq('title_key', key).eq('issue_key', issueKey(issue)).limit(1)
  if (!have?.length) {
    const { error } = await supabase.from('books').insert({
      owner_id: userId,
      title,
      issue,
      title_key: key,
      issue_key: issueKey(issue),
      year: Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null,
      bought_on: new Date().toISOString().slice(0, 10),
      value_cents: 0,
      paid_cents: 0,
    })
    if (error) {
      console.error('boughtRelease failed', error)
      return
    }
    await supabase.from('wishlist').delete().eq('owner_id', userId).eq('title_key', key).eq('issue', issue)
    after(() => matchThenFill(supabase, userId, key))
  }
  refresh()
}

/** Follows a character, so new series with them are announced on the dashboard. Following one twice changes nothing. */
export async function followCharacter(form: FormData) {
  const character = tidyCharacter(String(form.get('character') ?? ''))
  const key = titleKey(character)
  if (!character || !key) return
  const { supabase, userId } = await requireUser()
  const { count } = await supabase.from('character_follows').select('character_key', { count: 'exact', head: true }).eq('owner_id', userId)
  if ((count ?? 0) >= FOLLOW_LIMIT) return
  const { error } = await supabase.from('character_follows').upsert({ owner_id: userId, character, character_key: key.slice(0, 60) }, { onConflict: 'owner_id,character_key', ignoreDuplicates: true })
  if (error) console.error('followCharacter failed', error)
  refresh()
}

/** Stops following a character. */
export async function unfollowCharacter(key: string) {
  const { supabase, userId } = await requireUser()
  if (typeof key !== 'string' || !key || key.length > 60) return
  const { error } = await supabase.from('character_follows').delete().eq('owner_id', userId).eq('character_key', key)
  if (error) console.error('unfollowCharacter failed', error)
  refresh()
}

/** "Got it" on a new series: it stays in the list, and is no longer counted as news. */
export async function seenNewSeries(ids: string[]) {
  const { supabase, userId } = await requireUser()
  const fresh = (Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 140).slice(0, 100)
  if (!fresh.length) return
  const { data } = await supabase.from('member_details').select('character_seen').eq('id', userId).maybeSingle()
  const had = Array.isArray(data?.character_seen) ? (data.character_seen as string[]) : []
  // Series leave the calendar after a few weeks, so only the latest few hundred are worth keeping.
  const seen = [...new Set([...had, ...fresh])].slice(-300)
  const { error } = await supabase.from('member_details').upsert({ id: userId, character_seen: seen })
  if (error) console.error('seenNewSeries failed', error)
  refresh()
}
