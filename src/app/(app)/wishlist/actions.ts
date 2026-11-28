'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { toCents } from '@/lib/books'
import { titleKey } from '@/lib/series'

export async function addWish(form: FormData) {
  const { supabase, userId } = await requireUser()
  const title = String(form.get('title') ?? '').trim().slice(0, 120)
  const issue = String(form.get('issue') ?? '').trim().replace(/^#/, '').slice(0, 12)
  if (!title || !issue) redirect('/wishlist?error=missing')

  const { error } = await supabase.from('wishlist').upsert(
    {
      owner_id: userId,
      title_key: titleKey(title),
      title,
      issue,
      note: String(form.get('note') ?? '').trim().slice(0, 280) || null,
      max_cents: toCents(form.get('max')) || null,
    },
    { onConflict: 'owner_id,title_key,issue' },
  )
  if (error) console.error('addWish failed', error)
  redirect(error ? '/wishlist?error=save' : '/wishlist')
}

export async function removeWish(id: string) {
  const { supabase, userId } = await requireUser()
  const { error } = await supabase.from('wishlist').delete().eq('id', id).eq('owner_id', userId)
  if (error) console.error('removeWish failed', error)
  redirect(error ? '/wishlist?error=save' : '/wishlist')
}
