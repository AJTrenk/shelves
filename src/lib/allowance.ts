import type { SupabaseClient } from '@supabase/supabase-js'
import { AI_MONTHLY_ALLOWANCE } from '@/lib/books'

/** Free AI grades the member has left this calendar month (UTC, matching the database). */
export async function aiGradesLeft(supabase: SupabaseClient, userId: string) {
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const { count } = await supabase
    .from('ai_grades')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', monthStart)
  return Math.max(0, AI_MONTHLY_ALLOWANCE - (count ?? 0))
}
