import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Logo } from '@/components/book-bits'
import { LoginForm } from './login-form'
import { SiteFooter } from '@/components/legal'

export const metadata: Metadata = { title: 'Log in or sign up', description: 'Log in to Longbox, or sign up free to track your comic collection.', alternates: { canonical: '/login' } }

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
      <SiteFooter />
    </>
  )
}
