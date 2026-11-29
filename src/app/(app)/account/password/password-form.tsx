'use client'

import { useActionState } from 'react'
import { changePassword, type PasswordState } from '../actions'

export function PasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {})
  return (
    <form className="panel form" action={action}>
      {state.error ? <p className="note bad" role="alert">{state.error}</p> : null}
      <div className="field">
        <label htmlFor="password">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <div className="field">
        <label htmlFor="again">New password again</label>
        <input id="again" name="again" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <div>
        <button className="btn key" type="submit" disabled={pending}>{pending ? 'One moment' : 'Save new password'}</button>
      </div>
    </form>
  )
}
