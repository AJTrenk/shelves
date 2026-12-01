'use client'

import { useState } from 'react'
import { replacePhoto } from '@/app/(app)/book/[id]/actions'
import { PHOTO_BUCKET } from '@/lib/env'
import { preparePhoto, turnPhoto } from '@/lib/photo'
import { createClient } from '@/lib/supabase/client'

type Slot = 'front' | 'back' | 'spine'
const NAMES: Record<Slot, string> = { front: 'Front cover', back: 'Back cover', spine: 'Spine' }

/**
 * The photos saved with a book, with a way to turn one that is on its side,
 * swap one for a new photo, or add one that was never taken. Each change is
 * saved as a new file and the old one is removed.
 */
export function PhotoTools({ bookId, userId, photos }: { bookId: string; userId: string; photos: { slot: Slot; src: string | null }[] }) {
  const [busy, setBusy] = useState<Slot | null>(null)
  const [note, setNote] = useState<{ good: boolean; text: string } | null>(null)

  /** Saves a new photo into a slot. `make` produces the photo: a turned copy of the old one, or a fresh one. */
  async function save(slot: Slot, make: () => Promise<Blob>, done: string) {
    setBusy(slot)
    setNote(null)
    const supabase = createClient()
    let path: string | null = null
    try {
      const photo = await make()
      path = `${userId}/${crypto.randomUUID()}-${slot}.jpg`
      const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, photo, { contentType: 'image/jpeg' })
      if (error) throw error
      const outcome = await replacePhoto(bookId, slot, path)
      if (outcome.error) throw new Error(outcome.error)
      setNote({ good: true, text: done })
    } catch {
      // Do not leave the new file behind if it was never attached to the book.
      if (path) await supabase.storage.from(PHOTO_BUCKET).remove([path])
      setNote({ good: false, text: 'That photo could not be saved. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="stack" id="photos">
      <span className="lbl">Photos</span>
      <ul className="rows" style={{ marginTop: 0 }}>
        {photos.map(({ slot, src }) => (
          <li key={slot}>
            <div className="small">{NAMES[slot]}{src ? '' : <span className="muted">: none yet</span>}</div>
            <div className="acts">
              {src ? (
                <button
                  className="linkbtn small" type="button" disabled={busy !== null}
                  onClick={() => save(slot, async () => turnPhoto(await (await fetch(src)).blob()), `${NAMES[slot]} photo turned.`)}
                >
                  {busy === slot ? 'Working' : 'Turn'}
                </button>
              ) : null}
              <label className="linkbtn small" aria-disabled={busy !== null}>
                {src ? 'Replace' : busy === slot ? 'Working' : 'Add photo'}
                <input
                  type="file" accept="image/*" hidden disabled={busy !== null} aria-label={`${src ? 'Replace' : 'Add'} the ${NAMES[slot].toLowerCase()} photo`}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void save(slot, () => preparePhoto(file), `${NAMES[slot]} photo ${src ? 'replaced' : 'added'}.`)
                  }}
                />
              </label>
            </div>
          </li>
        ))}
      </ul>
      <span className={note && !note.good ? 'small' : 'muted small'} role={note ? (note.good ? 'status' : 'alert') : undefined}>
        {note ? note.text : 'Turn fixes a photo that is on its side or upside down.'}
      </span>
    </div>
  )
}
