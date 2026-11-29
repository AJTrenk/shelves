'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'

/** Switches the member's anonymous price sharing on or off. */
export async function setPriceSharing(form: FormData) {
  const { supabase } = await requireUser()
  const { error } = await supabase.rpc('set_price_sharing', { p_share: Boolean(form.get('share')) })
  if (error) console.error('set_price_sharing failed', error)
  redirect(error ? '/account?error=save' : '/account?saved=1')
}
