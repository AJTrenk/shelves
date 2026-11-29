import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { isConfigured } from '@/lib/env'
import { createClient } from '@/lib/supabase/server'

// Where the links in Longbox's emails land: "confirm your email" after sign-up
// and "reset your password". Supabase sends either a `code` (its default email
// templates) or a `token_hash` (custom templates). `next` says where to go
// afterwards; it must be a page on this site.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const asked = searchParams.get('next') ?? ''
  const next = /^\/[a-z0-9/_-]*$/i.test(asked) && !asked.startsWith('//') ? asked : '/shelf'
  const resetting = next.startsWith('/account/password')
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url))

  // Supabase says the link itself was no good: expired, or already used.
  if (searchParams.get('error') || searchParams.get('error_code')) return to(resetting ? '/forgot?error=link' : '/login?error=confirm')
  if (!isConfigured) return to('/login?error=confirm')

  const supabase = await createClient()
  if (code) {
    if (!(await supabase.auth.exchangeCodeForSession(code)).error) return to(next)
    // The link was good, but it was opened in a different browser from the one that asked for it,
    // so this browser cannot be logged in from it. A sign-up is confirmed all the same.
    return to(resetting ? '/forgot?error=browser' : '/login?confirmed=1')
  }
  if (tokenHash && type) {
    if (!(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error) return to(next)
  }
  return to(resetting ? '/forgot?error=link' : '/login?error=confirm')
}
