'use server'

import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { requireUser } from '@/lib/auth'
import { autoMatch } from '@/lib/auto-match'
import { tidyPublisher, toCents, toDate } from '@/lib/books'
import { issueKey, parseIssueList, titleKey } from '@/lib/series'

/**
 * Adds several issues of one series in one go: "Iron Man" 1-11. Each becomes a
 * book of its own with the shared details, no photos and no grade; the member
 * can open any of them afterwards to add those.
 */
export async function addRun(form: FormData) {
  const { supabase, userId } = await requireUser()
  const text = (key: string, max: number) => String(form.get(key) ?? '').trim().slice(0, max)
  const title = text('title', 120)
  const typed = text('issues', 600)
  const back = (problem: string) =>
    redirect(`/add/run?${new URLSearchParams({ error: problem, title, issues: typed, publisher: text('publisher', 60), year: text('year', 4), cover_price: text('cover_price', 12), paid: text('paid', 12) })}`)
  if (!title) back('title')
  const { issues, error: listError } = parseIssueList(typed)
  if (listError) back(listError)

  const year = parseInt(text('year', 4), 10)
  const key = titleKey(title)
  // Issues the member already has are left alone unless they ask for second copies.
  let skipped: string[] = []
  let wanted = issues
  if (form.get('extra_copies') !== 'on') {
    const { data: have, error } = await supabase.from('books').select('issue_key').eq('owner_id', userId).eq('title_key', key).limit(5000)
    if (error) back('save')
    const owned = new Set((have ?? []).map((b) => b.issue_key as string))
    skipped = issues.filter((issue) => owned.has(issueKey(issue)))
    wanted = issues.filter((issue) => !owned.has(issueKey(issue)))
  }

  if (wanted.length) {
    const shared = {
      owner_id: userId,
      title,
      title_key: key,
      publisher: tidyPublisher(text('publisher', 60)) || null,
      year: year >= 1900 && year <= 2100 ? year : null,
      cover_price_cents: Math.min(toCents(text('cover_price', 12)), 100_000) || null,
      paid_cents: toCents(text('paid', 12)),
      value_cents: 0,
      bought_on: toDate(text('bought_on', 10)),
    }
    const { error } = await supabase.from('books').insert(wanted.map((issue) => ({ ...shared, issue, issue_key: issueKey(issue) })))
    if (error) {
      console.error('addRun failed', error)
      back('save')
    }
    // Now that the member owns them, they come off the wishlist.
    await supabase.from('wishlist').delete().eq('owner_id', userId).eq('title_key', key).in('issue', wanted)
    after(async () => {
      try {
        await autoMatch(supabase, userId, key)
      } catch (problem) {
        console.error('Automatic catalog match failed', problem)
      }
    })
  }
  redirect(`/add/run?${new URLSearchParams({ added: String(wanted.length), skipped: skipped.join(', ').slice(0, 300), title })}`)
}
