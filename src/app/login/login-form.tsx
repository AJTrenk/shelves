'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useActionState } from 'react'
import { login, signup, type AuthState } from './actions'

export function LoginForm() {
  const params = useSearchParams()
  const isSignup = params.get('mode') === 'signup'
  // One form per mode, so switching modes starts with a clean slate.
  return isSignup ? <Form key="signup" isSignup /> : <Form key="login" linkFailed={params.get('error') === 'confirm'} />
}

function Form({ isSignup, linkFailed }: { isSignup?: boolean; linkFailed?: boolean }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(isSignup ? signup : login, {})
  const error = state.error ?? (linkFailed ? 'That confirmation link has expired or was already used. Log in, or sign up again.' : null)

  return (
    <div className="auth">
      <div className="stack">
        <h1>{isSignup ? 'Start your collection' : 'Log in'}</h1>
        <p className="muted">
          {isSignup ? 'Free for every member. No card needed.' : 'Welcome back to your collection.'}
        </p>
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
          {isSignup ? (
            <div className="field">
              <label htmlFor="handle">Member name</label>
              <input
                id="handle" name="handle" type="text" autoComplete="username" required
                minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" defaultValue={state.handle}
              />
              <span className="muted small">Other members see this on your listings. Letters, numbers and underscores.</span>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password" name="password" type="password" required minLength={isSignup ? 8 : undefined}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
            />
            {isSignup ? <span className="muted small">At least 8 characters.</span> : null}
          </div>
          <div>
            <button className="btn key" type="submit" disabled={pending}>
              {pending ? 'One moment' : isSignup ? 'Create my account' : 'Log in'}
            </button>
          </div>
        </form>
      )}
      <p className="muted">
        {isSignup ? 'Already a member? ' : 'New here? '}
        <Link href={isSignup ? '/login' : '/login?mode=signup'}>{isSignup ? 'Log in' : 'Sign up free'}</Link>
      </p>
    </div>
  )
}
