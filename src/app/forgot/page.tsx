import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Logo } from '@/components/book-bits'
import { ForgotForm } from './forgot-form'

export const metadata: Metadata = { title: 'Reset your password' }

export default function ForgotPage() {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Logo href="/" />
        </div>
      </header>
      <main className="wrap">
        <Suspense>
          <ForgotForm />
        </Suspense>
      </main>
    </>
  )
}
