'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { matchAllCopies } from '@/app/(app)/admin/actions'

const books = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'book' : 'books'}`

/**
 * The admin's button for filling in blank years, publishers and cover prices
 * across every collection from other members' copies. Works through them a
 * batch at a time until none are left.
 */
export function MatchCopies({ waiting }: { waiting: number }) {
  const router = useRouter()
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<{ filled: number; left: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setRunning(true)
    setError(null)
    let filled = 0
    try {
      for (let round = 0; round < 500; round++) {
        const step = await matchAllCopies()
        filled += step.filled
        setProgress({ filled, left: step.left })
        if (step.error) setError(step.error)
        if (step.error || step.filled === 0 || step.left === 0) break
      }
    } catch {
      setError('That stopped part way. Press the button to carry on.')
    } finally {
      setRunning(false)
      router.refresh()
    }
  }

  const left = progress ? progress.left : waiting
  return (
    <div className="stack">
      <div className="acts">
        <button className="btn" type="button" id="match-run" onClick={run} disabled={running || left === 0}>
          {running ? 'Filling in' : left === 0 ? 'Every copy already matches' : `Fill in ${books(left)} from other members' copies`}
        </button>
      </div>
      {progress ? (
        <p className="small" id="match-done" role="status">
          Filled in {books(progress.filled)}. {progress.left ? `${books(progress.left)} still to do.` : 'All done.'}
        </p>
      ) : null}
      {error ? <p className="note bad" role="alert">{error}</p> : null}
    </div>
  )
}
