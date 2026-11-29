import type { Metadata } from 'next'
import Link from 'next/link'
import { PasswordForm } from './password-form'

export const metadata: Metadata = { title: 'Set a new password' }

// Reached from the Account page, and from the link in a password-reset email
// (which logs the member in first).
export default function PasswordPage() {
  return (
    <>
      <p><Link href="/account">Back to my account</Link></p>
      <section className="auth" style={{ margin: 0 }}>
        <div className="stack">
          <h1>Set a new password</h1>
          <p className="muted">Choose a password of at least 8 characters. You stay logged in on this device.</p>
        </div>
        <PasswordForm />
      </section>
    </>
  )
}
