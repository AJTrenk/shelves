'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { tidyPhone } from '@/lib/books'
import { isConfigured } from '@/lib/env'
import { LEGAL } from '@/lib/legal'
import { createClient } from '@/lib/supabase/server'

export type AuthState = { error?: string; notice?: string; email?: string; handle?: string; name?: string; phone?: string; agreed?: boolean }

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
  redirect('/home')
}

export async function signup(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get('email') ?? '').trim()
  const password = String(form.get('password') ?? '')
  const handle = String(form.get('handle') ?? '').trim().toLowerCase()
  const name = String(form.get('name') ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  const phoneTyped = String(form.get('phone') ?? '').trim().slice(0, 30)
  const phone = tidyPhone(phoneTyped)
  const agreed = form.get('agree') === 'on'
  const back = { email, handle, name, phone: phoneTyped, agreed }
  if (!isConfigured) return { error: NOT_READY, ...back }
  if (name.length < 2) return { error: 'Enter your name.', ...back }
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: 'Enter a valid email address.', ...back }
  if (!phone) return { error: 'Enter a phone number with its area code, such as 201 555 0123.', ...back }
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) {
    return { error: 'Pick a username of 3 to 24 letters, numbers or underscores.', ...back }
  }
  if (password.length < 8) return { error: 'Use a password of at least 8 characters.', ...back }
  // The tick box on the form: old enough, and the terms and privacy policy accepted.
  if (!agreed) return { error: `Tick the box to confirm you are ${LEGAL.minAge} or older and agree to the terms and privacy policy.`, ...back }

  const supabase = await createClient()
  const { data: free } = await supabase.rpc('handle_available', { p_handle: handle })
  if (free === false) return { error: 'That username is taken. Try another.', ...back }

  const head = await headers()
  const origin = head.get('origin') ?? `https://${head.get('host')}`
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { handle, full_name: name, phone }, emailRedirectTo: `${origin}/auth/confirm` },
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
  if (data.session) redirect('/home')
  return { notice: `Check ${email} for a link to confirm your account, then log in.` }
}

/** Emails a link for setting a new password. Says the same thing whether or not the email has an account. */
export async function requestReset(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get('email') ?? '').trim()
  if (!isConfigured) return { error: NOT_READY, email }
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: 'Enter a valid email address.', email }

  const supabase = await createClient()
  const head = await headers()
  const origin = head.get('origin') ?? `https://${head.get('host')}`
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm?next=/account/password` })
  if (error) {
    console.error('resetPasswordForEmail failed', error.code)
    return {
      email,
      error:
        error.code === 'over_email_send_rate_limit'
          ? 'Too many emails right now. Wait a few minutes, then try again.'
          : 'The reset email could not be sent. Try again in a minute.',
    }
  }
  return { notice: `If ${email} has a Longbox account, a link to set a new password is on its way. Open it in this same browser.` }
}

export async function logout() {
  if (isConfigured) {
    const supabase = await createClient()
    await supabase.auth.signOut()
  }
  redirect('/')
}
