'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { tidyPhone } from '@/lib/books'

/** Switches the member's anonymous price sharing on or off. */
export async function setPriceSharing(form: FormData) {
  const { supabase } = await requireUser()
  const { error } = await supabase.rpc('set_price_sharing', { p_share: Boolean(form.get('share')) })
  if (error) console.error('set_price_sharing failed', error)
  redirect(error ? '/account?error=save' : '/account?saved=1')
}

/** Saves the member's name and phone number. Only they ever see them. */
export async function saveDetails(form: FormData) {
  const { supabase, userId } = await requireUser()
  const name = String(form.get('name') ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  const phone = tidyPhone(String(form.get('phone') ?? ''))
  if (name.length < 2) redirect('/account?error=name')
  if (!phone) redirect('/account?error=phone')
  const { error } = await supabase
    .from('member_details')
    .upsert({ id: userId, full_name: name, phone, updated_at: new Date().toISOString() })
  if (error) console.error('Saving account details failed', error)
  redirect(error ? '/account?error=save' : '/account?saved=details')
}

export type PasswordState = { error?: string }

export async function changePassword(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const { supabase } = await requireUser()
  const password = String(form.get('password') ?? '')
  if (password.length < 8) return { error: 'Use a password of at least 8 characters.' }
  if (password !== String(form.get('again') ?? '')) return { error: 'The two passwords do not match.' }
  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    console.error('Password change failed', error.code)
    return {
      error:
        error.code === 'same_password'
          ? 'That is your current password. Choose a different one.'
          : error.code === 'weak_password'
            ? 'That password is too easy to guess. Try a longer one.'
            : error.code === 'reauthentication_needed'
              ? 'For safety, log out, use "Forgot your password?" on the log in page, and set it from the emailed link.'
              : 'The password could not be changed. Try again in a minute.',
    }
  }
  redirect('/account?saved=password')
}
