'use server'

import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { loadConnections, standing } from '@/lib/connections'

const isId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)

/** Asks another member to connect. If they have already asked, this accepts their request instead. */
export async function requestConnection(otherId: string) {
  const { supabase, userId } = await requireUser()
  if (!isId(otherId) || otherId === userId) redirect('/connections?error=member')
  const state = standing(await loadConnections(supabase, userId), otherId)
  if (state === 'incoming') return acceptConnection(otherId)
  if (state === 'none') {
    const { error } = await supabase.from('connections').insert({ requester_id: userId, addressee_id: otherId })
    // 23505: they asked a moment ago, or this was pressed twice. Either way a request exists.
    if (error && error.code !== '23505') {
      console.error('requestConnection failed', error)
      redirect('/connections?error=save')
    }
  }
  redirect('/connections?done=asked')
}

/** Says yes to a request. From then on each member can see the other's collection. */
export async function acceptConnection(otherId: string) {
  const { supabase, userId } = await requireUser()
  if (!isId(otherId)) redirect('/connections?error=member')
  const { error } = await supabase
    .from('connections')
    .update({ accepted_at: new Date().toISOString() })
    .eq('requester_id', otherId)
    .eq('addressee_id', userId)
  if (error) {
    console.error('acceptConnection failed', error)
    redirect('/connections?error=save')
  }
  redirect('/connections?done=accepted')
}

/** Turns a request down, takes one back, or ends a connection. Works whichever side asked. */
export async function removeConnection(otherId: string) {
  const { supabase, userId } = await requireUser()
  if (!isId(otherId)) redirect('/connections?error=member')
  const [a, b] = await Promise.all([
    supabase.from('connections').delete().eq('requester_id', userId).eq('addressee_id', otherId),
    supabase.from('connections').delete().eq('requester_id', otherId).eq('addressee_id', userId),
  ])
  if (a.error || b.error) {
    console.error('removeConnection failed', a.error ?? b.error)
    redirect('/connections?error=save')
  }
  redirect('/connections?done=removed')
}
