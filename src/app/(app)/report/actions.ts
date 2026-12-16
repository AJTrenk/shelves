'use server'

import { requireUser } from '@/lib/auth'

/** The most reports one member can have waiting, so the queue cannot be flooded. */
const OPEN_LIMIT = 30

/**
 * Files a problem report from the page the member is on. It joins the queue
 * on the admin dashboard. `error` is a message to show, or null when it was filed.
 */
export async function reportIssue(page: string, text: string): Promise<{ error: string | null }> {
  const { supabase, userId } = await requireUser()
  const body = String(text ?? '').trim().slice(0, 2000)
  if (body.length < 5) return { error: 'Say what went wrong, in a sentence or two.' }
  // Only a path on this site is kept, never a full address.
  const path = String(page ?? '').startsWith('/') && !String(page).startsWith('//') ? String(page).slice(0, 300) : '/'
  const { count } = await supabase.from('issue_reports').select('id', { count: 'exact', head: true }).eq('reporter_id', userId).eq('status', 'open')
  if ((count ?? 0) >= OPEN_LIMIT) return { error: 'You already have a lot of reports waiting. We will get to them.' }
  const { error } = await supabase.from('issue_reports').insert({ reporter_id: userId, page: path, body })
  if (error) {
    console.error('reportIssue failed', error)
    return { error: 'The report could not be sent. Try again.' }
  }
  return { error: null }
}
