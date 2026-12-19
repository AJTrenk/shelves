import { NextResponse } from 'next/server'
import { PHOTO_TYPES, runAiGrade } from '@/lib/ai-grade'
import { getUser } from '@/lib/auth'
import { AI_GRADING } from '@/lib/features'
import type { Photo } from '@/lib/grading'
import { createAdminClient } from '@/lib/supabase/server'

export const maxDuration = 60

const MAX_BYTES = 3 * 1024 * 1024

const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message }, { status })

// POST photos of one book, get an AI grade estimate back.
// Each request to Claude uses one of the member's monthly AI grades.
export async function POST(request: Request) {
  // AI grade estimates are switched off for now (see lib/features).
  if (!AI_GRADING) return fail(403, 'switched_off', 'AI grade estimates are switched off for now. Choose a condition instead.')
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
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_BYTES) {
      return fail(400, 'bad_photo', 'That photo could not be read. Try a JPEG or PNG.')
    }
    photos.push({ label, file })
  }

  const known = Object.fromEntries(['title', 'issue', 'publisher', 'year'].map((k) => [k, String(form.get(k) ?? '').trim()]))
  const attempt = await runAiGrade(admin, user.userId, photos, known)
  if (!attempt.ok) return NextResponse.json({ code: attempt.code, message: attempt.message, left: attempt.left }, { status: attempt.status })
  return NextResponse.json({ ...attempt.result, id: attempt.id, left: attempt.left })
}
