import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { isConfigured } from '@/lib/env'
import { createClient } from '@/lib/supabase/server'

// Where the "confirm your email" link lands. Supabase sends either a `code`
// (its default email template) or a `token_hash` (custom templates).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null

  let ok = false
  if (isConfigured) {
    const supabase = await createClient()
    if (code) {
      ok = !(await supabase.auth.exchangeCodeForSession(code)).error
    } else if (tokenHash && type) {
      ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error
    }
  }
  return NextResponse.redirect(new URL(ok ? '/shelf' : '/login?error=confirm', request.url))
}
