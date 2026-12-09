'use client'

import { useState } from 'react'
import { SubmitButton } from '@/components/submit-button'

/**
 * A red Delete button. The first press asks once, in place, because a delete
 * cannot be undone and a phone screen is easy to brush; the second does it.
 */
export function DeleteButton({ action, label, question, fields }: { action: (form: FormData) => Promise<void>; label: string; question: string; /** Hidden values sent with the delete. */ fields?: Record<string, string> }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <div className="delete">
        <button className="btn danger" type="button" onClick={() => setAsking(true)}>{label}</button>
      </div>
    )
  }
  return (
    <form className="delete box" action={action}>
      {Object.entries(fields ?? {}).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <p role="alert">{question}</p>
      <div className="acts">
        <SubmitButton className="btn danger" busy="Deleting">Yes, delete it</SubmitButton>
        <button className="btn ghost" type="button" onClick={() => setAsking(false)}>Keep it</button>
      </div>
    </form>
  )
}
