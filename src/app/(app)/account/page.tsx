import type { Metadata } from 'next'
import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import { setPriceSharing } from './actions'

export const metadata: Metadata = { title: 'Account' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default function AccountPage(props: Props) {
  return (
    <>
      <section className="stack">
        <h1>Account</h1>
      </section>
      <Suspense fallback={<p className="muted">Loading your account</p>}>
        <Account {...props} />
      </Suspense>
    </>
  )
}

async function Account({ searchParams }: Props) {
  const [query, { supabase, userId }] = await Promise.all([searchParams, requireUser()])
  const [{ data, error }, sharing] = await Promise.all([
    supabase.from('profiles').select('handle').eq('id', userId).maybeSingle(),
    supabase.rpc('price_sharing'),
  ])
  if (error || sharing.error) throw new Error((error ?? sharing.error)?.message)

  return (
    <section className="auth" style={{ margin: 0, maxWidth: 620 }}>
      {query.error ? (
        <p className="note bad" role="alert">That change could not be saved. Try again.</p>
      ) : query.saved ? (
        <p className="note good" role="status">Saved.</p>
      ) : null}
      <div className="panel stack">
        <span className="lbl">Member name</span>
        <b>{data?.handle}</b>
        <span className="muted small">Other members see this on books you list.</span>
      </div>
      <form className="panel form" action={setPriceSharing}>
        <h2>Longbox price data</h2>
        <p className="muted">
          Longbox builds its own price guide from what members paid for their books, asked for them and sold them for.
          Your prices are only ever used in combined figures, such as the typical price paid for an issue, and only
          once three or more members have a price for it. Nobody is shown what you paid.
        </p>
        <label className="check">
          <input type="checkbox" name="share" defaultChecked={sharing.data !== false} />
          <span>
            <b>Include what I paid and sold for</b>
            <br />
            <span className="muted">
              Untick this to take your purchase and sale prices out of the price data. Asking prices on books you list
              stay in, because the marketplace already shows them.
            </span>
          </span>
        </label>
        <div><button className="btn" type="submit">Save</button></div>
      </form>
    </section>
  )
}
