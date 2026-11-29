import 'server-only'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { isConfigured } from '@/lib/env'
import { createClient } from '@/lib/supabase/server'

/** The signed-in member, or null. Verifies the session token; never trusts the cookie alone. */
export async function getUser() {
  if (!isConfigured) return null
  // A login can only be checked for a real request, never ahead of time:
  // the check compares the session's expiry with the current time.
  await connection()
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const userId = data?.claims.sub
  return userId ? { supabase, userId, email: typeof data?.claims.email === 'string' ? data.claims.email : null } : null
}

/** For pages and actions that need a member: sends everyone else to the login page. */
export async function requireUser() {
  const user = await getUser()
  if (!user) redirect('/login')
  return user
}
