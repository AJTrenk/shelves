'use client'

import { useFormStatus } from 'react-dom'

/** A form button that shows `busy` and cannot be pressed twice while its form is being sent. */
export function SubmitButton({ children, busy, className = 'btn' }: { children: React.ReactNode; busy: string; className?: string }) {
  const { pending } = useFormStatus()
  return (
    <button className={className} type="submit" disabled={pending} aria-busy={pending}>
      {pending ? busy : children}
    </button>
  )
}
