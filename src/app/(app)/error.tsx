'use client'

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="panel stack">
      <h2>This page could not load</h2>
      <p className="muted">
        Something went wrong on our side. Try again. If the site was only just set up, the database step may not be
        finished yet.
      </p>
      <div>
        <button className="btn" type="button" onClick={reset}>Try again</button>
      </div>
    </div>
  )
}
