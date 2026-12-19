import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { requireUser } from '@/lib/auth'
import { loadConnections, standing } from '@/lib/connections'
import { acceptConnection, removeConnection, requestConnection } from './actions'

export const metadata: Metadata = { title: 'Connections' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const DONE: Record<string, string> = {
  asked: 'Request sent. They will see it on their Connections page.',
  accepted: 'You are connected. You can now see each other’s collections.',
  removed: 'Done.',
}

export default function ConnectionsPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Connections</h1>
        <p className="muted lede-sm">
          Connect with another member to see each other&apos;s collections. They have to say yes first. A connection
          sees your books and their condition, and your asking price on books you have listed. They never see what you
          paid, your values or your wishlist. Either of you can end it at any time.
        </p>
      </section>
      <Suspense fallback={<p className="muted">Loading your connections</p>}>
        <Connections {...props} />
      </Suspense>
    </>
  )
}

async function Connections({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  // Usernames are lower-case letters, digits and underscores, so nothing else is searched for.
  const q = typeof query.q === 'string' ? query.q.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24) : ''
  const [all, found] = await Promise.all([
    loadConnections(supabase, userId),
    q.length >= 2 ? supabase.from('profiles').select('id, handle').ilike('handle', `${q.replace(/_/g, '\\_')}%`).neq('id', userId).order('handle').limit(12) : null,
  ])
  if (found?.error) throw new Error(found.error.message)
  const matches = (found?.data ?? []) as { id: string; handle: string }[]
  const done = typeof query.done === 'string' ? DONE[query.done] : null

  return (
    <section className="auth" style={{ margin: 0, maxWidth: 680 }}>
      {query.error ? <p className="note bad" role="alert">That did not go through. Try again.</p> : done ? <p className="note good" role="status">{done}</p> : null}

      <div className="panel stack" id="find">
        <h2>Find a member</h2>
        <form className="toolbar" action="/connections" role="search">
          <div className="grow">
            <input type="search" name="q" defaultValue={q} maxLength={24} placeholder="Their username" aria-label="Username" autoComplete="off" />
          </div>
          <button className="btn small" type="submit">Search</button>
        </form>
        {q.length >= 2 ? (
          matches.length ? (
            <ul className="rows">
              {matches.map((m) => {
                const state = standing(all, m.id)
                return (
                  <li key={m.id}>
                    <div><b>{m.handle}</b></div>
                    {state === 'connected' ? (
                      <Link className="btn ghost small" href={`/member/${m.handle}`}>See their collection</Link>
                    ) : state === 'outgoing' ? (
                      <span className="chip quiet">Request sent</span>
                    ) : (
                      <form action={requestConnection.bind(null, m.id)}>
                        <SubmitButton className="btn small" busy="Sending">{state === 'incoming' ? 'Accept their request' : 'Connect'}</SubmitButton>
                      </form>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="muted" role="status">No member has a username starting with &quot;{q}&quot;.</p>
          )
        ) : q ? (
          <p className="muted" role="status">Type at least two characters of their username.</p>
        ) : null}
      </div>

      {all.incoming.length ? (
        <div className="panel stack" id="requests">
          <h2>Requests to connect with you</h2>
          <ul className="rows">
            {all.incoming.map((c) => (
              <li key={c.id}>
                <div><b>{c.handle}</b><p className="muted small">Wants to see your collection and show you theirs.</p></div>
                <div className="acts">
                  <form action={acceptConnection.bind(null, c.id)}><SubmitButton className="btn small" busy="Accepting">Accept</SubmitButton></form>
                  <form action={removeConnection.bind(null, c.id)}><SubmitButton className="btn ghost small" busy="Declining">Decline</SubmitButton></form>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="panel stack" id="connected">
        <h2>Your connections</h2>
        {all.connected.length ? (
          <ul className="rows">
            {all.connected.map((c) => (
              <li key={c.id}>
                <div><Link href={`/member/${c.handle}`}><b>{c.handle}</b></Link></div>
                <div className="acts">
                  <Link className="btn small" href={`/member/${c.handle}`}>See their collection</Link>
                  <form action={removeConnection.bind(null, c.id)}><SubmitButton className="btn ghost small" busy="Removing">Remove</SubmitButton></form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nobody yet. Search for a member by username to send a request.</p>
        )}
      </div>

      {all.outgoing.length ? (
        <div className="panel stack" id="sent">
          <h2>Requests you sent</h2>
          <ul className="rows">
            {all.outgoing.map((c) => (
              <li key={c.id}>
                <div><b>{c.handle}</b><p className="muted small">Waiting for them to accept.</p></div>
                <form action={removeConnection.bind(null, c.id)}><SubmitButton className="btn ghost small" busy="Taking it back">Take it back</SubmitButton></form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
