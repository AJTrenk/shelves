import type { SupabaseClient } from '@supabase/supabase-js'
import { PLANS, type PlanId } from '@/lib/books'

/** The limit handed to the database for an account with unlimited AI: far more than anyone can use in a month. */
const NO_LIMIT = 1_000_000

/**
 * The plan a member is on and how many AI grades and cover reads it gives them
 * a month. No membership record means the free plan. An account marked
 * unlimited keeps its plan but has no monthly limits.
 */
export async function memberLimits(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from('memberships').select('plan, unlimited_ai').eq('member_id', userId).maybeSingle()
  const named = data?.plan as PlanId | undefined
  const plan: PlanId = named && named in PLANS ? named : 'free'
  const unlimited = data?.unlimited_ai === true
  return { plan, unlimited, grades: unlimited ? NO_LIMIT : PLANS[plan].grades, reads: unlimited ? NO_LIMIT : PLANS[plan].reads }
}

/** AI grades the member has left this calendar month (UTC, matching the database), and their monthly limit. */
export async function aiGrades(supabase: SupabaseClient, userId: string) {
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const [limits, { count }] = await Promise.all([
    memberLimits(supabase, userId),
    supabase.from('ai_grades').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', monthStart),
  ])
  return { plan: limits.plan, unlimited: limits.unlimited, limit: limits.grades, reads: limits.reads, left: Math.max(0, limits.grades - (count ?? 0)) }
}
