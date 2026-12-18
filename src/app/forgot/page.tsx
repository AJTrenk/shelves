import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Logo } from '@/components/book-bits'
import { ForgotForm } from './forgot-form'
import { SiteFooter } from '@/components/legal'

export const metadata: Metadata = { title: 'Reset your password', robots: { index: false, follow: false } }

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
      <SiteFooter />
    </>
  )
}
