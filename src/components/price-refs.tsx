'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { clearPriceRefs, lookUpPrices } from '@/app/(app)/admin/books/actions'
import { DeleteButton } from '@/components/delete-button'

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/**
 * The admin's PriceCharting look-up. Runs a few issues at a time until none
 * are left, at PriceCharting's pace of one request a second, and can be
 * stopped. The figures are a reference for the admin: nothing is saved as a
 * Longbox price.
 */
export function PriceRefs({ waiting, saved, back }: { waiting: number; saved: number; back: string }) {
  const router = useRouter()
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<{ looked: number; found: number; left: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stop = useRef(false)

  async function run() {
    setRunning(true)
    setError(null)
    stop.current = false
    let looked = 0, found = 0
    try {
      for (let round = 0; round < 400 && !stop.current; round++) {
        const step = await lookUpPrices()
        looked += step.looked
        found += step.found
        setProgress({ looked, found, left: step.left })
        if (step.error) setError(step.error)
        if (step.error || step.looked === 0 || step.left === 0) break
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
        <button className="btn small" type="button" onClick={run} disabled={running || left === 0}>
          {running ? 'Looking up prices' : left === 0 ? 'Every issue has been looked up' : `Look up ${count(left, 'issue', 'issues')} at PriceCharting`}
        </button>
        {running ? <button className="btn ghost small" type="button" onClick={() => { stop.current = true }}>Stop</button> : null}
      </div>
      {running && !progress ? <p className="muted small" role="status">About two seconds an issue. Keep this page open.</p> : null}
      {progress ? (
        <p className="small" role="status">
          Looked up {count(progress.looked, 'issue', 'issues')}; PriceCharting had {progress.found.toLocaleString('en-US')}.{' '}
          {progress.left ? `${progress.left.toLocaleString('en-US')} still to go${running ? '. Keep this page open.' : '.'}` : 'All done.'}
        </p>
      ) : null}
      {error ? <p className="note bad" role="alert">{error}</p> : null}
      {saved > 0 && !running ? (
        <details className="small">
          <summary>If the PriceCharting subscription ends</summary>
          <p className="muted">Their licence asks for every figure fetched from them to be deleted. This does that. Your Longbox prices stay.</p>
          <DeleteButton
            action={clearPriceRefs}
            label="Delete every PriceCharting figure"
            question={`Delete the PriceCharting figures saved for ${count(saved, 'issue', 'issues')}? This cannot be undone, though they can be looked up again.`}
            fields={{ back }}
          />
        </details>
      ) : null}
    </div>
  )
}
