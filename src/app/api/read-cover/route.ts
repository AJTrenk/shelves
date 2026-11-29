import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { memberPlan } from '@/lib/allowance'
import { PLANS } from '@/lib/books'
import { readCover } from '@/lib/cover-reading'
import { createAdminClient } from '@/lib/supabase/server'

export const maxDuration = 30

const MAX_BYTES = 3 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp']

const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message }, { status })

// POST a front cover photo, get back the title, issue, publisher, year and
// variant Claude could read from it. Does not grade and does not use an AI grade.
export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return fail(401, 'signed_out', 'Log in again to read a cover.')

  const admin = createAdminClient()
  if (!admin || !process.env.ANTHROPIC_API_KEY) {
    return fail(503, 'not_configured', 'Reading covers is not switched on yet. Type the details in for now.')
  }

  const form = await request.formData().catch(() => null)
  const file = form?.get('front')
  if (!(file instanceof File) || file.size === 0) return fail(400, 'no_front', 'Add a front cover photo first.')
  if (!TYPES.includes(file.type) || file.size > MAX_BYTES) {
    return fail(400, 'bad_photo', 'That photo could not be read. Try a JPEG or PNG.')
  }

  const limit = PLANS[await memberPlan(admin, user.userId)].reads
  const { data: claimId, error: claimError } = await admin.rpc('claim_cover_read', { p_user: user.userId, p_limit: limit })
  if (claimError) {
    console.error('claim_cover_read failed', claimError)
    return fail(500, 'server', 'Reading covers is having trouble. Try again in a minute.')
  }
  if (!claimId) {
    return fail(429, 'limit_reached', `You have read ${limit} covers this month, which is your plan's limit. Type the details in, or wait for next month.`)
  }

  let outcome, usage, model
  try {
    ;({ outcome, usage, model } = await readCover(file))
  } catch (error) {
    // The request itself failed, so it does not count against the member.
    await admin.from('cover_reads').delete().eq('id', claimId)
    console.error('Cover reading request failed', error)
    return error instanceof Anthropic.RateLimitError
      ? fail(429, 'busy', 'Reading covers is busy. Wait a minute, then try again.')
      : fail(502, 'ai_failed', 'The cover could not be read just now. Try again.')
  }

  // What each read cost is kept, so the real price per read can be checked.
  await admin.from('cover_reads').update({ model, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens }).eq('id', claimId)

  if (!outcome.ok) {
    return fail(
      422,
      outcome.reason,
      outcome.reason === 'not_comic'
        ? 'That does not look like a comic book. Try a clearer photo of the front cover.'
        : 'Longbox could not read that cover. Try a clearer photo, or type the details in.',
    )
  }
  return NextResponse.json({ identified: outcome.identified })
}
