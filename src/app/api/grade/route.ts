import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { aiGradesLeft } from '@/lib/allowance'
import { getUser } from '@/lib/auth'
import { AI_MONTHLY_ALLOWANCE } from '@/lib/books'
import { gradeFromPhotos, type Photo } from '@/lib/grading'
import { createAdminClient } from '@/lib/supabase/server'

export const maxDuration = 60

const MAX_BYTES = 3 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp']

const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message }, { status })

// POST photos of one book, get an AI grade estimate back.
// Each request to Claude uses one of the member's monthly AI grades.
export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return fail(401, 'signed_out', 'Log in again to use AI grading.')

  const admin = createAdminClient()
  if (!admin || !process.env.ANTHROPIC_API_KEY) {
    return fail(503, 'not_configured', 'AI grading is not switched on yet. Set your own grade for now.')
  }

  const form = await request.formData().catch(() => null)
  if (!form) return fail(400, 'bad_request', 'The photos did not arrive. Try again.')

  const photos: Photo[] = []
  for (const label of ['front', 'back', 'spine'] as const) {
    const file = form.get(label)
    if (!(file instanceof File) || file.size === 0) continue
    if (!TYPES.includes(file.type) || file.size > MAX_BYTES) {
      return fail(400, 'bad_photo', 'That photo could not be read. Try a JPEG or PNG.')
    }
    photos.push({ label, file })
  }
  if (photos[0]?.label !== 'front') return fail(400, 'no_front', 'Add a front cover photo first.')

  const { data: claimId, error: claimError } = await admin.rpc('claim_ai_grade', {
    p_user: user.userId,
    p_limit: AI_MONTHLY_ALLOWANCE,
  })
  if (claimError) {
    console.error('claim_ai_grade failed', claimError)
    return fail(500, 'server', 'AI grading is having trouble. Try again in a minute.')
  }
  if (!claimId) {
    return fail(429, 'allowance_used', "You have used this month's free AI grades. Set your own grade, or wait for next month.")
  }

  const known = Object.fromEntries(['title', 'issue', 'publisher', 'year'].map((k) => [k, String(form.get(k) ?? '').trim()]))

  let outcome, usage
  try {
    ;({ outcome, usage } = await gradeFromPhotos(photos, known))
  } catch (error) {
    // The request itself failed, so hand the grade back to the member.
    await admin.from('ai_grades').delete().eq('id', claimId)
    console.error('Grading request failed', error)
    return error instanceof Anthropic.RateLimitError
      ? fail(429, 'busy', 'AI grading is busy. Wait a minute, then try again.')
      : fail(502, 'ai_failed', 'The estimate did not finish. Try again.')
  }

  // What the request cost is kept even when no grade came back, so the real price per grade can be checked.
  await admin.from('ai_grades').update({ input_tokens: usage.inputTokens, output_tokens: usage.outputTokens }).eq('id', claimId)
  const left = await aiGradesLeft(admin, user.userId)

  if (!outcome.ok) {
    return NextResponse.json(
      {
        code: outcome.reason,
        left,
        message:
          outcome.reason === 'not_comic'
            ? 'That does not look like a comic book. Try a clearer photo of the front cover.'
            : 'The estimate came back incomplete. Try again with a clearer photo.',
      },
      { status: 422 },
    )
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
    return fail(500, 'server', 'The estimate could not be saved. Try again.')
  }

  return NextResponse.json({ ...result, id: claimId, left })
}
