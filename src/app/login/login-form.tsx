'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useActionState } from 'react'
import { LEGAL } from '@/lib/legal'
import { login, signup, type AuthState } from './actions'

export function LoginForm() {
  const params = useSearchParams()
  const isSignup = params.get('mode') === 'signup'
  // One form per mode, so switching modes starts with a clean slate.
  return isSignup ? (
    <Form key="signup" isSignup />
  ) : (
    <Form key="login" linkFailed={params.get('error') === 'confirm'} confirmed={params.get('confirmed') === '1'} />
  )
}

function Form({ isSignup, linkFailed, confirmed }: { isSignup?: boolean; linkFailed?: boolean; confirmed?: boolean }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(isSignup ? signup : login, {})
  const error =
    state.error ??
    (linkFailed ? 'That link has expired or was already used. If you have confirmed your email, log in. If not, sign up again.' : null)

  return (
    <div className="auth">
      <div className="stack">
        <h1>{isSignup ? 'Start your collection' : 'Log in'}</h1>
        <p className="muted">
          {isSignup ? 'Free to start. No card needed.' : 'Welcome back to your collection.'}
        </p>
      </div>
      {state.notice ? (
        <p className="note good" role="status">{state.notice}</p>
      ) : (
        <form className="panel form" action={action}>
          {error ? (
            <p className="note bad" role="alert">{error}</p>
          ) : confirmed ? (
            <p className="note good" role="status">Your email is confirmed. Log in to open your collection.</p>
          ) : null}
          {isSignup ? (
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" name="name" type="text" autoComplete="name" required minLength={2} maxLength={80} defaultValue={state.name} />
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.email} />
          </div>
          {isSignup ? (
            <>
              <div className="field">
                <label htmlFor="phone">Phone number</label>
                <input id="phone" name="phone" type="tel" autoComplete="tel" required maxLength={30} placeholder="201 555 0123" defaultValue={state.phone} />
                <span className="muted small">Kept private. Other members never see your name, email or phone.</span>
              </div>
              <div className="field">
                <label htmlFor="handle">Username</label>
                <input
                  id="handle" name="handle" type="text" autoComplete="username" required
                  minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" defaultValue={state.handle}
                />
                <span className="muted small">Other members see this on your listings. Letters, numbers and underscores.</span>
              </div>
            </>
          ) : null}
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password" name="password" type="password" required minLength={isSignup ? 8 : undefined}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
            />
            {isSignup ? <span className="muted small">At least 8 characters.</span> : <Link className="small" href="/forgot">Forgot your password?</Link>}
          </div>
          {isSignup ? (
            <label className="check" htmlFor="agree">
              <input id="agree" name="agree" type="checkbox" required defaultChecked={state.agreed} />
              <span className="small">
                I am {LEGAL.minAge} or older, and I agree to the <Link href="/terms" target="_blank">Terms of use</Link> and
                the <Link href="/privacy" target="_blank">Privacy policy</Link>.
              </span>
            </label>
          ) : null}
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
