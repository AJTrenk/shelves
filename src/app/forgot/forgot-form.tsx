'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useActionState } from 'react'
import { requestReset, type AuthState } from '../login/actions'

const PROBLEMS: Record<string, string> = {
  link: 'That reset link has expired or was already used. Ask for a new one below.',
  browser: 'Open the reset link in the same browser you asked for it from. Ask for a new link below, then open it here.',
}

export function ForgotForm() {
  const params = useSearchParams()
  const [state, action, pending] = useActionState<AuthState, FormData>(requestReset, {})
  const error = state.error ?? PROBLEMS[params.get('error') ?? ''] ?? null

  return (
    <div className="auth">
      <div className="stack">
        <h1>Reset your password</h1>
        <p className="muted">Enter the email you signed up with and Longbox will send you a link to set a new password.</p>
      </div>
      {state.notice ? (
        <p className="note good" role="status">{state.notice}</p>
      ) : (
        <form className="panel form" action={action}>
          {error ? <p className="note bad" role="alert">{error}</p> : null}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.email} />
          </div>
          <div>
            <button className="btn key" type="submit" disabled={pending}>{pending ? 'One moment' : 'Email me a reset link'}</button>
          </div>
        </form>
      )}
      <p className="muted"><Link href="/login">Back to log in</Link></p>
    </div>
  )
}
