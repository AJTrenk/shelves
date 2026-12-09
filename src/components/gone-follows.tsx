import { stopFollowing } from '@/app/(app)/market/actions'
import { SubmitButton } from '@/components/submit-button'
import { money } from '@/lib/books'
import type { Follow } from '@/lib/follows'

/** Listings the member followed that have since been sold or taken down, each with a button to clear it. */
export function GoneFollows({ gone }: { gone: Follow[] }) {
  if (!gone.length) return null
  return (
    <section className="box" id="gone-follows">
      <h3>No longer listed</h3>
      <p className="muted small">You followed {gone.length === 1 ? 'this listing' : 'these listings'}. {gone.length === 1 ? 'It has' : 'They have'} been sold or taken down.</p>
      <ul className="rows" style={{ marginTop: 0 }}>
        {gone.map((f) => (
          <li key={f.book_id}>
            <div>
              <b>{f.title} #{f.issue}</b>
              <span className="muted small"> {f.ask_cents ? `was ${money(f.ask_cents)}` : 'was trade only'}</span>
            </div>
            <form action={stopFollowing.bind(null, f.book_id)}>
              <SubmitButton className="btn ghost small" busy="Clearing">Clear</SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </section>
  )
}
