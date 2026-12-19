import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { isAdmin } from '@/lib/admin'
import { memberLimits } from '@/lib/allowance'
import { requireUser } from '@/lib/auth'
import { money, PLAN_IDS, PLANS } from '@/lib/books'
import { saveDetails, setPriceSharing } from './actions'
import { AI_GRADING } from '@/lib/features'

export const metadata: Metadata = { title: 'Account' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const SAVED: Record<string, string> = {
  details: 'Your details are saved.',
  password: 'Your password is changed.',
}
const ERRORS: Record<string, string> = {
  name: 'Enter your name.',
  phone: 'Enter a phone number with its area code, such as 201 555 0123.',
}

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
  const [query, { supabase, userId, email }] = await Promise.all([searchParams, requireUser()])
  const [profile, details, sharing, usage, limits, admin] = await Promise.all([
    supabase.from('profiles').select('handle').eq('id', userId).maybeSingle(),
    supabase.from('member_details').select('full_name, phone').eq('id', userId).maybeSingle(),
    supabase.rpc('price_sharing'),
    supabase.rpc('my_usage'),
    memberLimits(supabase, userId),
    isAdmin(userId),
  ])
  if (profile.error || sharing.error) throw new Error((profile.error ?? sharing.error)?.message)
  const used = (Array.isArray(usage.data) ? usage.data[0] : usage.data) as { grades_used: number; reads_used: number } | null
  const { plan, unlimited } = limits
  const mine = PLANS[plan]
  const saved = typeof query.saved === 'string' ? (SAVED[query.saved] ?? 'Saved.') : null
  const problem = typeof query.error === 'string' ? (ERRORS[query.error] ?? 'That change could not be saved. Try again.') : null

  return (
    <section className="auth" style={{ margin: 0, maxWidth: 680 }}>
      {problem ? <p className="note bad" role="alert">{problem}</p> : saved ? <p className="note good" role="status">{saved}</p> : null}

      {admin ? (
        <div className="panel stack" id="admin">
          <h2>Admin</h2>
          <p className="muted">You run Longbox. See every member and every book on the site.</p>
          <div><Link className="btn" href="/admin">Open the admin dashboard</Link></div>
        </div>
      ) : null}

      <form className="panel form" id="details" action={saveDetails}>
        <h2>Your details</h2>
        <div className="row2">
          <div className="field">
            <label htmlFor="ac-name">Name</label>
            <input id="ac-name" name="name" type="text" autoComplete="name" required minLength={2} maxLength={80} defaultValue={details.data?.full_name ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="ac-phone">Phone number</label>
            <input id="ac-phone" name="phone" type="tel" autoComplete="tel" required maxLength={30} placeholder="201 555 0123" defaultValue={details.data?.phone ?? ''} />
          </div>
        </div>
        <div className="kv">
          <div><span className="lbl">Email</span><b>{email ?? 'Not available'}</b></div>
          <div><span className="lbl">Username</span><b>{profile.data?.handle}</b></div>
          <div><span className="lbl">Password</span><b><Link href="/account/password">Change password</Link></b></div>
        </div>
        <p className="muted small">
          Your name, email and phone number are private. Other people only ever see your username, on books you list. A book you list for sale or trade is public: anyone can see the listing, its photo, its condition and your asking price, without logging in.
          Members you connect with can see the books in your collection, but never what you paid or your values.
          Longbox staff can see your details and your collection, to run the site and help you.
          The full detail is in the <Link href="/privacy">privacy policy</Link> and the <Link href="/terms">terms of use</Link>.
        </p>
        <div><button className="btn" type="submit">Save details</button></div>
      </form>

      <div className="panel stack" id="plan">
        <h2>Your plan: {mine.name}</h2>
        <div className="kv">
          {AI_GRADING ? <div><span className="lbl">AI grades this month</span><b>{used?.grades_used ?? 0} <span className="muted small">{unlimited ? 'used, no limit' : `of ${mine.grades} used`}</span></b></div> : null}
          <div><span className="lbl">Covers read this month</span><b>{used?.reads_used ?? 0} <span className="muted small">{unlimited ? 'used, no limit' : `of ${mine.reads} used`}</span></b></div>
          <div><span className="lbl">Books in your collection</span><b>No limit</b></div>
        </div>
        <ul className="rows" style={{ marginTop: 0 }}>
          {PLAN_IDS.map((id) => {
            const p = PLANS[id]
            return (
              <li key={id}>
                <div>
                  <b>{p.name}</b>
                  {id === plan ? <> <span className="chip ok">Your plan</span></> : null}
                  <p className="muted small">
                    {[...(AI_GRADING ? [`${p.grades} AI grades a month`] : []), `${p.reads.toLocaleString('en-US')} covers read a month`, 'As many books as you like', ...p.extras].join(' · ')}
                  </p>
                </div>
                <div className="num"><b>{p.monthlyCents ? `${money(p.monthlyCents)} a month` : 'Free'}</b></div>
              </li>
            )
          })}
        </ul>
        <p className="muted small">Paid plans are not open yet. When they are, you will be able to change plan here.</p>
      </div>

      <form className="panel form" action={setPriceSharing}>
        <h2>Longbox price data</h2>
        <p className="muted">
          Longbox also keeps a record of which comics members have added (title, issue, publisher, year and cover
          price), to build its own comic database. That record says what the comic is, never whose it was, and it
          stays after a book is removed.
        </p>
        <p className="muted">
          Longbox builds its own price guide from what members paid for their books, asked for them and sold them for.
          Your prices are only ever used in combined figures, such as the typical price paid for an issue, and only
          once three or more members have a price for it. No other member is shown what you paid.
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
