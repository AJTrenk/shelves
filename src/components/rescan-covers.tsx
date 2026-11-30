'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { rescanCovers } from '@/app/(app)/admin/actions'

/** Reads the cover price off every saved cover that has none, a few books at a time, until done. */
export function RescanCovers({ missing }: { missing: number }) {
  const router = useRouter()
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<{ scanned: number; found: number; left: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setRunning(true)
    setError(null)
    let scanned = 0, found = 0
    try {
      // Each call reads a handful of covers; stop when none are left or a call gets nowhere.
      for (let round = 0; round < 500; round++) {
        const step = await rescanCovers()
        scanned += step.scanned
        found += step.found
        setProgress({ scanned, found, left: step.left })
        if (step.error) setError(step.error)
        if (step.error || step.scanned === 0 || step.left === 0) break
      }
    } catch {
      setError('That stopped part way. Press the button to carry on.')
    } finally {
      setRunning(false)
      router.refresh()
    }
  }

  const left = progress ? progress.left : missing
  return (
    <div className="stack" id="rescan">
      <div className="acts">
        <button className="btn" type="button" onClick={run} disabled={running || left === 0}>
          {running ? 'Reading covers' : left === 0 ? 'Every cover has been checked' : `Read cover prices for ${left.toLocaleString('en-US')} ${left === 1 ? 'book' : 'books'}`}
        </button>
      </div>
      {progress ? (
        <p className="small" role="status">
          Checked {progress.scanned.toLocaleString('en-US')} {progress.scanned === 1 ? 'cover' : 'covers'} and found a price on{' '}
          {progress.found.toLocaleString('en-US')}. {progress.left ? `${progress.left.toLocaleString('en-US')} still to check.` : 'All done.'}
        </p>
      ) : null}
      {error ? <p className="note bad" role="alert">{error}</p> : null}
    </div>
  )
}
