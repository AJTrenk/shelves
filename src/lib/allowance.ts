import type { SupabaseClient } from '@supabase/supabase-js'
import { PLANS, type PlanId } from '@/lib/books'

/** The plan a member is on. No membership record means the free plan. */
export async function memberPlan(supabase: SupabaseClient, userId: string): Promise<PlanId> {
  const { data } = await supabase.from('memberships').select('plan').eq('member_id', userId).maybeSingle()
  const plan = data?.plan as PlanId | undefined
  return plan && plan in PLANS ? plan : 'free'
}

/** AI grades the member has left this calendar month (UTC, matching the database), and their monthly limit. */
export async function aiGrades(supabase: SupabaseClient, userId: string) {
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const [plan, { count }] = await Promise.all([
    memberPlan(supabase, userId),
    supabase.from('ai_grades').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', monthStart),
  ])
  const limit = PLANS[plan].grades
  return { plan, limit, left: Math.max(0, limit - (count ?? 0)) }
}
