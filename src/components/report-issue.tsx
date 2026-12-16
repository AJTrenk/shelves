'use client'

import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { reportIssue } from '@/app/(app)/report/actions'

/**
 * "Report a problem", at the foot of every member page. The report carries the
 * page it was sent from and goes to the queue on the admin dashboard.
 */
export function ReportIssue() {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ good: boolean; text: string } | null>(null)

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      const outcome = await reportIssue(`${path}${window.location.search}`, text)
      if (outcome.error) setNote({ good: false, text: outcome.error })
      else {
        setText('')
        setOpen(false)
        setNote({ good: true, text: 'Thanks. Your report is in the queue for the Longbox team.' })
      }
    } catch {
      setNote({ good: false, text: 'The report could not be sent. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="report" id="report-issue">
      {open ? (
        <form className="panel form report-form" onSubmit={send}>
          <label htmlFor="report-text">What went wrong?</label>
          <textarea id="report-text" rows={4} maxLength={2000} required minLength={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: my Iron Man books are showing as one series, but they are two runs." autoFocus />
          <p className="muted small">Longbox notes the page you are on. The team reads every report.</p>
          <div className="acts">
            <button className="btn small" type="submit" disabled={busy}>{busy ? 'Sending' : 'Send report'}</button>
            <button className="btn ghost small" type="button" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="btn ghost small" type="button" onClick={() => { setOpen(true); setNote(null) }}>Report a problem</button>
      )}
      {note ? <p className={note.good ? 'note good' : 'note bad'} role={note.good ? 'status' : 'alert'}>{note.text}</p> : null}
    </div>
  )
}
