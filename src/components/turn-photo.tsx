'use client'

import { useState } from 'react'
import { replacePhoto } from '@/app/(app)/book/[id]/actions'
import { PHOTO_BUCKET } from '@/lib/env'
import { turnPhoto } from '@/lib/photo'
import { createClient } from '@/lib/supabase/client'

type Slot = 'front' | 'back' | 'spine'
const NAMES: Record<Slot, string> = { front: 'front cover', back: 'back cover', spine: 'spine' }

/**
 * Turns a saved photo that is on its side or upside down. The turned copy is
 * saved as a new file and the old one is removed.
 */
export function TurnPhoto({ bookId, userId, photos }: { bookId: string; userId: string; photos: { slot: Slot; src: string }[] }) {
  const [busy, setBusy] = useState<Slot | null>(null)
  const [failed, setFailed] = useState(false)

  async function turn(slot: Slot, src: string) {
    setBusy(slot)
    setFailed(false)
    const supabase = createClient()
    let path: string | null = null
    try {
      const original = await (await fetch(src)).blob()
      const turned = await turnPhoto(original)
      path = `${userId}/${crypto.randomUUID()}-${slot}.jpg`
      const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, turned, { contentType: 'image/jpeg' })
      if (error) throw error
      const outcome = await replacePhoto(bookId, slot, path)
      if (outcome.error) throw new Error(outcome.error)
    } catch {
      // Do not leave the turned copy behind if it was never attached to the book.
      if (path) await supabase.storage.from(PHOTO_BUCKET).remove([path])
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }

  if (!photos.length) return null
  return (
    <div className="stack" id="turn-photo">
      <div className="acts">
        {photos.map(({ slot, src }) => (
          <button key={slot} className="linkbtn small" type="button" disabled={busy !== null} onClick={() => turn(slot, src)}>
            {busy === slot ? 'Turning' : photos.length === 1 ? 'Turn photo' : `Turn ${NAMES[slot]}`}
          </button>
        ))}
      </div>
      <span className="muted small">{failed ? 'That photo could not be turned. Try again.' : 'Photo on its side or upside down? Press to turn it.'}</span>
    </div>
  )
}
