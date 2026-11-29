import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import type { SupabaseClient } from '@supabase/supabase-js'
import { aiGrades, memberPlan } from '@/lib/allowance'
import { PLANS, type GradeResult } from '@/lib/books'
import { gradeFromPhotos, type Known, type Photo } from '@/lib/grading'

// One AI grade from start to finish: take it from the member's monthly
// allowance, ask Claude, and keep the estimate. Used when adding a book
// (photos just taken) and from a saved book's page (photos already stored).

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export type AiGradeAttempt =
  | { ok: true; id: string; result: Omit<GradeResult, 'id' | 'left'>; left: number }
  | { ok: false; status: number; code: string; message: string; left?: number }

/** `admin` is the server-only client: members cannot write AI grade records themselves. */
export async function runAiGrade(admin: SupabaseClient, userId: string, photos: Photo[], known: Known): Promise<AiGradeAttempt> {
  if (photos[0]?.label !== 'front') return { ok: false, status: 400, code: 'no_front', message: 'Add a front cover photo first.' }

  const limit = PLANS[await memberPlan(admin, userId)].grades
  const { data: claimId, error: claimError } = await admin.rpc('claim_ai_grade', { p_user: userId, p_limit: limit })
  if (claimError) {
    console.error('claim_ai_grade failed', claimError)
    return { ok: false, status: 500, code: 'server', message: 'AI grading is having trouble. Try again in a minute.' }
  }
  if (!claimId) {
    return { ok: false, status: 429, code: 'allowance_used', message: `You have used all ${limit} of this month's AI grades. Set your own grade, or wait for next month.` }
  }

  let outcome, usage
  try {
    ;({ outcome, usage } = await gradeFromPhotos(photos, known))
  } catch (error) {
    // The request itself failed, so hand the grade back to the member.
    await admin.from('ai_grades').delete().eq('id', claimId)
    console.error('Grading request failed', error)
    return error instanceof Anthropic.RateLimitError
      ? { ok: false, status: 429, code: 'busy', message: 'AI grading is busy. Wait a minute, then try again.' }
      : { ok: false, status: 502, code: 'ai_failed', message: 'The estimate did not finish. Try again.' }
  }

  // What the request cost is kept even when no grade came back, so the real price per grade can be checked.
  await admin.from('ai_grades').update({ input_tokens: usage.inputTokens, output_tokens: usage.outputTokens }).eq('id', claimId)
  const { left } = await aiGrades(admin, userId)

  if (!outcome.ok) {
    return {
      ok: false,
      status: 422,
      code: outcome.reason,
      left,
      message:
        outcome.reason === 'not_comic'
          ? 'That does not look like a comic book. Try a clearer photo of the front cover.'
          : 'The estimate came back incomplete. Try again with a clearer photo.',
    }
  }

  const { result, model } = outcome
  const { error: saveError } = await admin
    .from('ai_grades')
    .update({
      grade: result.grade,
      grade_low: result.low,
      grade_high: result.high,
      defects: result.defects,
      summary: result.summary,
      photo_notes: result.photoNotes,
      model,
    })
    .eq('id', claimId)
  if (saveError) {
    console.error('Saving the AI grade failed', saveError)
    return { ok: false, status: 500, code: 'server', message: 'The estimate could not be saved. Try again.' }
  }
  return { ok: true, id: claimId as string, result, left }
}
