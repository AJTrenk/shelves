'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { isConfigured } from '@/lib/env'
import { createClient } from '@/lib/supabase/server'

export type AuthState = { error?: string; notice?: string; email?: string; handle?: string }

const NOT_READY = 'Accounts are not switched on yet. Check back soon.'

export async function login(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get('email') ?? '').trim()
  const password = String(form.get('password') ?? '')
  if (!isConfigured) return { error: NOT_READY, email }
  if (!email || !password) return { error: 'Enter your email and password.', email }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    return {
      email,
      error:
        error.code === 'email_not_confirmed'
          ? 'Confirm your email first. The link is in the message we sent when you signed up.'
          : error.code === 'invalid_credentials'
            ? 'That email and password do not match.'
            : 'Logging in did not work. Try again in a minute.',
    }
  }
  redirect('/shelf')
}

export async function signup(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get('email') ?? '').trim()
  const password = String(form.get('password') ?? '')
  const handle = String(form.get('handle') ?? '').trim().toLowerCase()
  const back = { email, handle }
  if (!isConfigured) return { error: NOT_READY, ...back }
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: 'Enter a valid email address.', ...back }
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) {
    return { error: 'Pick a member name of 3 to 24 letters, numbers or underscores.', ...back }
  }
  if (password.length < 8) return { error: 'Use a password of at least 8 characters.', ...back }

  const supabase = await createClient()
  const { data: free } = await supabase.rpc('handle_available', { p_handle: handle })
  if (free === false) return { error: 'That member name is taken. Try another.', ...back }

  const head = await headers()
  const origin = head.get('origin') ?? `https://${head.get('host')}`
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { handle }, emailRedirectTo: `${origin}/auth/confirm` },
  })
  if (error) {
    return {
      ...back,
      error:
        error.code === 'weak_password'
          ? 'That password is too easy to guess. Try a longer one.'
          : error.code === 'over_email_send_rate_limit'
            ? 'Too many sign-ups right now. Wait a few minutes, then try again.'
            : 'Signing up did not work. Try again in a minute.',
    }
  }
  // With email confirmation switched off in Supabase, the member is logged in at once.
  if (data.session) redirect('/shelf')
  return { notice: `Check ${email} for a link to confirm your account, then log in.` }
}

export async function logout() {
  if (isConfigured) {
    const supabase = await createClient()
    await supabase.auth.signOut()
  }
  redirect('/')
}
