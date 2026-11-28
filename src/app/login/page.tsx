import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Logo } from '@/components/book-bits'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Log in' }

export default function LoginPage() {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Logo href="/" />
        </div>
      </header>
      <main className="wrap">
        <Suspense>
          <LoginForm />
        </Suspense>
      </main>
    </>
  )
}
