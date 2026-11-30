import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

export type Connection = { id: string; handle: string; since: string }

/** A member's connections: accepted ones, requests waiting on them, and requests they sent. */
export async function loadConnections(supabase: SupabaseClient, userId: string) {
  // The database only ever returns rows the member is part of.
  const { data, error } = await supabase
    .from('connections')
    .select('requester_id, addressee_id, accepted_at, created_at')
    .order('created_at', { ascending: false })
    .limit(2000)
  if (error) throw new Error(error.message)
  const rows = data as { requester_id: string; addressee_id: string; accepted_at: string | null; created_at: string }[]
  const others = [...new Set(rows.map((r) => (r.requester_id === userId ? r.addressee_id : r.requester_id)))]
  const names = new Map<string, string>()
  if (others.length) {
    const found = await supabase.from('profiles').select('id, handle').in('id', others)
    if (found.error) throw new Error(found.error.message)
    for (const p of found.data as { id: string; handle: string }[]) names.set(p.id, p.handle)
  }
  const connected: Connection[] = [], incoming: Connection[] = [], outgoing: Connection[] = []
  for (const r of rows) {
    const mine = r.requester_id === userId
    const id = mine ? r.addressee_id : r.requester_id
    const handle = names.get(id)
    if (!handle) continue
    const entry = { id, handle, since: r.accepted_at ?? r.created_at }
    if (r.accepted_at) connected.push(entry)
    else (mine ? outgoing : incoming).push(entry)
  }
  return { connected, incoming, outgoing }
}

/** How the member stands with one other member. */
export function standing(all: Awaited<ReturnType<typeof loadConnections>>, otherId: string) {
  if (all.connected.some((c) => c.id === otherId)) return 'connected' as const
  if (all.incoming.some((c) => c.id === otherId)) return 'incoming' as const
  if (all.outgoing.some((c) => c.id === otherId)) return 'outgoing' as const
  return 'none' as const
}
