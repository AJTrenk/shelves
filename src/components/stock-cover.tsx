'use client'

import { useState, type ReactNode } from 'react'

/**
 * The catalog's scan of a comic's cover, standing in for a book with no photo
 * of its own, and marked as such. If the picture cannot be loaded the drawn
 * cover is shown instead.
 */
export function StockCover({ src, name, fallback }: { src: string; name: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <>{fallback}</>
  return (
    <div className="cover stock">
      <img src={src} alt={`Stock cover of ${name}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      <span className="stock-tag">Stock cover</span>
    </div>
  )
}
