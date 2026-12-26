'use client'

import { useState, useTransition } from 'react'
import { releaseCovers, type Covers } from '@/app/(app)/home/actions'

const See = ({ href, what }: { href: string; what: string }) => (
  <a href={href} target="_blank" rel="noreferrer" aria-label={`See the ${what} (opens Metron in a new tab)`}>See cover ↗</a>
)

/**
 * "Covers and variants" under an upcoming issue. Opens a short list: the main
 * cover and each variant cover Metron lists, each with a link to see it on
 * Metron. The pictures themselves are not shown on Longbox. Looked up the
 * first time it is opened.
 */
export function ReleaseCovers({ id, name }: { id: number; name: string }) {
  const [open, setOpen] = useState(false)
  const [covers, setCovers] = useState<Covers | null>(null)
  const [loading, startLoading] = useTransition()

  function toggle() {
    const next = !open
    setOpen(next)
    if (next && !covers?.detail && !loading) {
      startLoading(async () => {
        try {
          setCovers(await releaseCovers(id))
        } catch {
          setCovers({ error: 'The covers could not be fetched just now. Try again in a minute.', detail: null })
        }
      })
    }
  }

  const detail = covers?.detail
  const variants = detail?.variants ?? []
  return (
    <div className="covers">
      <button type="button" className="link small" aria-expanded={open} onClick={toggle}>
        {open ? 'Hide covers and variants' : 'Covers and variants'}
      </button>
      {open ? (
        <div className="covers-list" role="region" aria-label={`Covers of ${name}`} aria-live="polite">
          {loading || !covers ? (
            <p className="muted small">Looking up the covers</p>
          ) : !detail ? (
            <p className="note bad small" role="alert">{covers.error}</p>
          ) : (
            <>
              <ul>
                <li>
                  <span><b>Main cover</b>{detail.price ? <span className="muted"> · {detail.price}</span> : null}</span>
                  {detail.image ? <See href={detail.image} what={`main cover of ${name}`} /> : <span className="muted">No picture yet</span>}
                </li>
                {variants.map((v, i) => (
                  <li key={i}>
                    <span>{v.name || 'Variant cover'}{v.price ? <span className="muted"> · {v.price}</span> : null}</span>
                    {v.image ? <See href={v.image} what={`${v.name || 'variant cover'} of ${name}`} /> : <span className="muted">No picture yet</span>}
                  </li>
                ))}
              </ul>
              <p className="muted small">
                {variants.length === 0 ? 'No variant covers are listed yet.' : variants.length === 1 ? '1 variant cover listed so far.' : `${variants.length} variant covers listed so far.`}{' '}
                More are often added closer to release.
                {detail.url ? <> <a href={detail.url} target="_blank" rel="noreferrer">This issue on Metron ↗</a></> : null}
              </p>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
