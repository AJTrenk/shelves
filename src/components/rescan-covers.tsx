'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { fixPhotos, rescanCovers } from '@/app/(app)/admin/actions'

const JOBS = {
  prices: { run: rescanCovers, id: 'rescan', start: (n: number) => `Read cover prices for ${n.toLocaleString('en-US')} ${n === 1 ? 'book' : 'books'}`, busy: 'Reading covers', none: 'Every cover has been checked', found: 'found a price on' },
  photos: { run: fixPhotos, id: 'fix-photos', start: (n: number) => `Check ${n.toLocaleString('en-US')} cover ${n === 1 ? 'photo' : 'photos'} and stand up the sideways ones`, busy: 'Checking photos', none: 'Every photo has been checked', found: 'turned' },
}

/**
 * Runs one of the admin's cover jobs a few books at a time until it is done:
 * reading missing cover prices, or standing sideways photos upright.
 */
export function RescanCovers({ missing, kind = 'prices' }: { missing: number; kind?: keyof typeof JOBS }) {
  const job = JOBS[kind]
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
        const step = await job.run()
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
    <div className="stack" id={job.id}>
      <div className="acts">
        <button className="btn" type="button" onClick={run} disabled={running || left === 0}>
          {running ? job.busy : left === 0 ? job.none : job.start(left)}
        </button>
      </div>
      {progress ? (
        <p className="small" role="status">
          Checked {progress.scanned.toLocaleString('en-US')} {progress.scanned === 1 ? 'cover' : 'covers'} and {job.found}{' '}
          {progress.found.toLocaleString('en-US')}. {progress.left ? `${progress.left.toLocaleString('en-US')} still to check.` : 'All done.'}
        </p>
      ) : null}
      {error ? <p className="note bad" role="alert">{error}</p> : null}
    </div>
  )
}
