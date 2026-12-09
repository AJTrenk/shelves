'use server'

import { refresh } from 'next/cache'
import { after } from 'next/server'
import { requireUser } from '@/lib/auth'
import { autoMatch } from '@/lib/auto-match'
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
    after(async () => {
      try {
        await autoMatch(supabase, userId, key)
      } catch (problem) {
        console.error('Automatic catalog match failed', problem)
      }
    })
  }
  refresh()
}
