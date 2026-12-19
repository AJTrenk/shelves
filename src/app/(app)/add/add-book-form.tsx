'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { MarksPicker, NO_MARKS, PublisherPicker, VariantPicker, variantValue } from '@/components/book-fields'
import { ConditionPicker, NO_CONDITION, conditionResult } from '@/components/condition-picker'
import { priceInput, type GradeResult, tidyPublisher } from '@/lib/books'
import { titleKey } from '@/lib/series'
import { PHOTO_BUCKET } from '@/lib/env'
import { preparePhoto, turnBy, turnPhoto } from '@/lib/photo'
import { createClient } from '@/lib/supabase/client'
import { addBook } from './actions'

const SLOTS = [
  { key: 'front', title: 'Front cover', hint: 'Read to fill in the details' },
  { key: 'back', title: 'Back cover', hint: 'Optional' },
  { key: 'spine', title: 'Spine', hint: 'Optional' },
] as const
type SlotKey = (typeof SLOTS)[number]['key']
type Photo = { blob: Blob; preview: string }

const BLANK = { title: '', issue: '', publisher: '', variant: '', year: '', coverPrice: '', value: '', paid: '', boughtOn: '', legacy: '', runYear: '' }

/** Shrinks a phone photo to a size that uploads fast and that the cover reader handles well, and stands it upright. */
async function shrink(file: File): Promise<Photo> {
  const blob = await preparePhoto(file)
  return { blob, preview: URL.createObjectURL(blob) }
}

export function AddBookForm({
  userId,
  boxes = [],
  readLimit,
  unlimited,
  known,
  mySeries = [],
}: {
  /** The series the member already has books of. */
  mySeries?: { title: string; key: string; books: number }[]
  userId: string
  /** The boxes the member already uses, offered as they type. */
  boxes?: string[]
  /** Cover reads the member's plan gives them each month. */
  readLimit: number
  /** The account has no monthly limit on cover reads. */
  unlimited: boolean
  /** Details already known, for a book coming from the wishlist or another copy of one already owned. */
  known: { title: string; issue: string; publisher: string; year: string }
}) {
  const [photos, setPhotos] = useState<Partial<Record<SlotKey, Photo>>>({})
  // Adding without a picture: the photo slots and the cover reader, which needs a photo, are put away.
  const [noPhoto, setNoPhoto] = useState(false)
  const [fields, setFields] = useState({ ...BLANK, ...known })
  // One of the five conditions, a graded case with its grade, or nothing yet.
  const [condition, setCondition] = useState(NO_CONDITION)
  // The box being filled. It stays after a save, so a whole box can be entered one book after another.
  const [box, setBox] = useState('')
  const [isVariant, setIsVariant] = useState(false)
  const [marks, setMarks] = useState(NO_MARKS)
  // How many copies of this book the member is adding.
  const [copies, setCopies] = useState('1')
  const howMany = Math.min(Math.max(Math.trunc(Number(copies)) || 1, 1), 25)
  // Series the member has whose title is this one with a subtitle added or dropped: usually the
  // same series, read two ways off two covers. Offered, never applied without a press.
  const typedKey = titleKey(fields.title)
  const sameSeries =
    typedKey.length < 3 || mySeries.some((s) => s.key === typedKey)
      ? []
      : mySeries.filter((s) => s.key.startsWith(`${typedKey} `) || typedKey.startsWith(`${s.key} `)).slice(0, 2)
  // Bumped after each save, so the pickers start fresh for the next book.
  const [round, setRound] = useState(0)
  const [reading, setReading] = useState(false)
  const [readNote, setReadNote] = useState<{ good: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const router = useRouter()

  function skipPhotos() {
    setNoPhoto(true)
    setPhotos({})
    setReadNote(null)
  }

  const set = (key: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFields((f) => ({ ...f, [key]: e.target.value }))

  async function pick(key: SlotKey, file: File | undefined) {
    return place(key, file ? () => shrink(file) : null)
  }

  /** Turns a photo that came out on its side or upside down. */
  async function turn(key: SlotKey) {
    const current = photos[key]
    return place(key, current ? async () => { const blob = await turnPhoto(current.blob); return { blob, preview: URL.createObjectURL(blob) } } : null)
  }

  /** Turns the front photo as the AI said it needs, without throwing away what the AI just read. */
  async function standUp(turns: number) {
    const current = photos.front
    if (!current) return
    try {
      const blob = await turnBy(current.blob, turns)
      setPhotos((p) => {
        if (p.front !== current) return p
        URL.revokeObjectURL(current.preview)
        return { ...p, front: { blob, preview: URL.createObjectURL(blob) } }
      })
    } catch {
      // The photo stays as it is; the member can still turn it by hand.
    }
  }

  async function place(key: SlotKey, make: (() => Promise<Photo>) | null) {
    if (!make) return
    try {
      const photo = await make()
      setPhotos((p) => {
        if (p[key]) URL.revokeObjectURL(p[key].preview)
        return { ...p, [key]: photo }
      })
      // A new photo makes what was read from the old one stale.
      setReadNote(null)
    } catch {
      setReadNote({ good: false, text: 'That photo could not be read. Try a JPEG or PNG.' })
    }
  }

  /** Fills in what was read from the cover, without overwriting what the member typed. */
  function fillFrom({ title, issue, publisher, year, variant, coverPriceCents, turns, legacy, runYear }: GradeResult['identified']) {
    // The AI saw the cover lying on its side or upside down: stand the photo up before it is saved.
    if (turns) void standUp(turns)
    setFields((f) => ({
      ...f,
      title: f.title || title || '',
      issue: f.issue || issue || '',
      publisher: f.publisher || tidyPublisher(publisher),
      year: f.year || (year ? String(year) : ''),
      variant: f.variant || variant || '',
      coverPrice: f.coverPrice || priceInput(coverPriceCents),
      legacy: f.legacy || (legacy ? String(legacy) : ''),
      runYear: f.runYear || (runYear ? String(runYear) : ''),
    }))
    if (variant) setIsVariant(true)
  }

  /** Reads the title, issue, publisher, year and cover price from the front cover. */
  async function readCover() {
    if (!photos.front) return setReadNote({ good: false, text: 'Add a front cover photo first.' })
    setReading(true)
    setReadNote(null)
    const body = new FormData()
    body.set('front', photos.front.blob, 'front.jpg')
    try {
      const response = await fetch('/api/read-cover', { method: 'POST', body })
      const data = await response.json()
      if (!response.ok) return setReadNote({ good: false, text: data.message ?? 'The cover could not be read. Try again.' })
      fillFrom(data.identified)
      setReadNote({ good: true, text: 'Filled in from the cover. Check it before you save.' })
    } catch {
      setReadNote({ good: false, text: 'The cover could not be read. Check your connection and try again.' })
    } finally {
      setReading(false)
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!fields.title.trim()) return setSaveError('Add a title first.')
    const chosen = conditionResult(condition)
    if (chosen.incomplete) return setSaveError('Choose the grade printed on the case, or press CGC graded again to turn it off.')
    setSaving(true)
    setSaveError(null)

    const supabase = createClient()
    const batch = crypto.randomUUID()
    const paths: Record<SlotKey, string | null> = { front: null, back: null, spine: null }
    const uploaded: string[] = []
    let message = 'The book could not be saved. Try again.'
    try {
      for (const { key } of SLOTS) {
        const photo = photos[key]
        if (!photo) continue
        const path = `${userId}/${batch}-${key}.jpg`
        const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, photo.blob, { contentType: 'image/jpeg' })
        if (error) throw error
        uploaded.push(path)
        paths[key] = path
      }
      // Every extra copy gets the cover photo too, as a file of its own, so removing one copy never takes another's picture.
      const extraFronts: string[] = []
      for (let i = 1; photos.front && i < howMany; i++) {
        const path = `${userId}/${batch}-front-copy${i + 1}.jpg`
        const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, photos.front.blob, { contentType: 'image/jpeg' })
        if (error) throw error
        uploaded.push(path)
        extraFronts.push(path)
      }
      const outcome = await addBook({
        ...fields,
        variant: variantValue(isVariant, fields.variant),
        signature: marks.signed ? marks.kind : null,
        signedBy: marks.signedBy,
        remarked: marks.remarked,
        remarkBy: marks.remarkBy,
        grading: chosen.grade === null ? 'later' : 'own',
        ownGrade: chosen.grade,
        certified: chosen.certified,
        aiGradeId: null,
        box,
        photos: paths,
        copies: howMany,
        extraFronts,
      })
      if (!outcome.error) {
        // Next.js keeps this page alive in the background, so clear it for the next book.
        Object.values(photos).forEach((p) => URL.revokeObjectURL(p.preview))
        setPhotos({})
        setFields(BLANK)
        setIsVariant(false)
        setMarks(NO_MARKS)
        setCopies('1')
        setRound((n) => n + 1)
        setCondition(NO_CONDITION)
        setReadNote(null)
        setSaving(false)
        return router.push(outcome.filed ? `/series?open=${encodeURIComponent(outcome.filed.key)}&filed=${encodeURIComponent(outcome.filed.title)}&apart=${encodeURIComponent(outcome.filed.apart)}` : '/shelf')
      }
      message = outcome.error
    } catch (error) {
      console.error(error) // an upload or the connection failed; the general message covers it
    }
    // Nothing was saved, so do not leave orphaned photos behind.
    if (uploaded.length) await supabase.storage.from(PHOTO_BUCKET).remove(uploaded)
    setSaveError(message)
    setSaving(false)
  }

  return (
    <section className="two">
      <form className="panel form" onSubmit={save} noValidate>
        <div className="seg" id="add-mode" role="group" aria-label="How to add this book">
          <button type="button" aria-pressed={!noPhoto} onClick={() => setNoPhoto(false)}>With photos</button>
          <button type="button" aria-pressed={noPhoto} onClick={skipPhotos}>No photo</button>
        </div>
        {noPhoto ? (
          <p className="muted small" id="no-photo-note">
            Type the title and issue and save. Once the series is matched to the catalog, Longbox shows a stock cover
            of the issue, marked as stock. You can add your own photos from the book&apos;s page at any time.
          </p>
        ) : (
          <>
        <div>
          <p className="lbl" style={{ marginBottom: 6 }}>Photos</p>
          <div className="slots">
            {SLOTS.map(({ key, title, hint }) => (
              <div className="slot-wrap" key={key}>
              <label className="slot">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    pick(key, e.target.files?.[0])
                    e.target.value = '' // so the same file can be picked again
                  }}
                  aria-label={`${title} photo`}
                />
                {photos[key] ? (
                  <>
                    <img src={photos[key].preview} alt={`${title} photo`} />
                    <span className="tag">{title}</span>
                  </>
                ) : (
                  <span>
                    <b>{title}</b>
                    <span className="muted">{hint}<br />Tap to add</span>
                  </span>
                )}
              </label>
              {photos[key] ? (
                <button className="linkbtn small" type="button" onClick={() => turn(key)} aria-label={`Turn the ${title.toLowerCase()} photo`}>Turn photo</button>
              ) : null}
              </div>
            ))}
          </div>
        </div>
        <div className="acts">
          <button className="btn key" type="button" onClick={readCover} disabled={reading}>
            {reading ? 'Reading the cover' : 'Read the cover'}
          </button>
          <span className="muted small">
            Fills in the title, issue, publisher, year and cover price from your photo. {unlimited ? 'Your account reads as many covers as you like.' : `Your plan reads ${readLimit} covers a month.`}
          </span>
        </div>
        {readNote ? <p className={readNote.good ? 'note good' : 'note bad'} role={readNote.good ? 'status' : 'alert'}>{readNote.text}</p> : null}
          </>
        )}
        <div className="row2">
          <div className="field">
            <label htmlFor="a-title">Title</label>
            <input id="a-title" type="text" autoComplete="off" maxLength={120} placeholder="The Amazing Spider-Man" value={fields.title} onChange={set('title')} />
          </div>
          <div className="field">
            <label htmlFor="a-issue">Issue</label>
            <input id="a-issue" type="text" autoComplete="off" maxLength={12} placeholder="300" value={fields.issue} onChange={set('issue')} />
          </div>
        </div>
        {sameSeries.length ? (
          <div className="note" id="same-series">
            <p>
              You already have {sameSeries.map((s) => `${s.title} (${s.books} ${s.books === 1 ? 'book' : 'books'})`).join(' and ')}.
              If this book belongs with {sameSeries.length === 1 ? 'it' : 'one of them'}, use the same title so they count as one series.
            </p>
            <div className="acts">
              {sameSeries.map((s) => (
                <button className="btn ghost small" type="button" key={s.key} onClick={() => setFields((f) => ({ ...f, title: s.title }))}>Use &quot;{s.title}&quot;</button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="row2">
          <div className="field">
            <label htmlFor="a-pub">Publisher</label>
            <PublisherPicker key={round} id="a-pub" value={fields.publisher} onChange={(publisher) => setFields((f) => ({ ...f, publisher }))} />
          </div>
          <div className="field">
            <label htmlFor="a-year">Year</label>
            <input id="a-year" type="number" min={1900} max={2100} placeholder="1988" value={fields.year} onChange={set('year')} />
          </div>
        </div>
        <VariantPicker id="a-variant" on={isVariant} text={fields.variant} onToggle={setIsVariant} onText={(variant) => setFields((f) => ({ ...f, variant }))} />
        <ConditionPicker id="a-condition" value={condition} onChange={(value) => { setCondition(value); setSaveError(null) }} />
        <details className="small" id="a-run" open={Boolean(fields.runYear || fields.legacy)}>
          <summary>Which run of this series is it?</summary>
          <p className="muted">
            Many titles have started again at #1 more than once. If you own two runs with the same title, Longbox uses these to
            file the book with the right one. Read the cover fills them in when it can; leave them blank if you are not sure.
          </p>
          <div className="row2">
            <div className="field">
              <label htmlFor="a-run-year">Year the series began</label>
              <input id="a-run-year" type="number" min={1930} max={2100} placeholder="2024" value={fields.runYear} onChange={set('runYear')} />
            </div>
            <div className="field">
              <label htmlFor="a-legacy">Legacy number on the cover</label>
              <input id="a-legacy" type="number" min={1} max={99999} placeholder="LGY 672" value={fields.legacy} onChange={set('legacy')} />
            </div>
          </div>
        </details>
        <MarksPicker id="a-marks" value={marks} onChange={setMarks} />
        <div className="row2">
          <div className="field">
            <label htmlFor="a-value">Your value estimate ($)</label>
            <input id="a-value" type="number" min={0} step={0.01} inputMode="decimal" placeholder="Same as what you paid" value={fields.value} onChange={set('value')} />
          </div>
          <div className="field">
            <label htmlFor="a-paid">What you paid ($)</label>
            <input id="a-paid" type="number" min={0} step={0.01} inputMode="decimal" placeholder={fields.coverPrice ? 'Cover price' : '0.00'} value={fields.paid} onChange={set('paid')} />
          </div>
        </div>
        <div className="row2">
          <div className="field">
            <label htmlFor="a-cover-price">Original cover price ($)</label>
            <input id="a-cover-price" type="number" min={0} step={0.01} inputMode="decimal" placeholder="1.00" value={fields.coverPrice} onChange={set('coverPrice')} />
          </div>
          <div className="field">
            <label htmlFor="a-bought">When you bought it</label>
            <input id="a-bought" type="date" value={fields.boughtOn} onChange={set('boughtOn')} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="a-box">Storage location (box)</label>
          <input id="a-box" type="text" list="a-boxes" maxLength={40} placeholder="Optional, such as Long box 1" value={box} onChange={(e) => setBox(e.target.value)} />
          <datalist id="a-boxes">{boxes.map((b) => <option key={b} value={b} />)}</datalist>
          <span className="muted small">Stays filled in for the next book, so you can enter a box one book after another.</span>
        </div>
        <div className="field copies">
          <label htmlFor="a-copies">How many copies</label>
          <div className="stepper">
            <button className="btn ghost" type="button" aria-label="One copy fewer" disabled={howMany <= 1} onClick={() => setCopies(String(howMany - 1))}>-</button>
            <input id="a-copies" type="number" min={1} max={25} step={1} inputMode="numeric" value={copies} onChange={(e) => setCopies(e.target.value)} onBlur={() => setCopies(String(howMany))} />
            <button className="btn ghost" type="button" aria-label="One copy more" disabled={howMany >= 25} onClick={() => setCopies(String(howMany + 1))}>+</button>
          </div>
          {howMany > 1 ? (
            <p className="muted small" id="copies-note">
              Saves {howMany} books with these details, {fields.paid ? 'each at the price you paid, ' : ''}so you can set the condition, price or sell each one on its own later.
            </p>
          ) : null}
        </div>
        <p className="muted small">
          Once Longbox sets a recommended price for this book, your collection value uses that. Until then it uses
          your estimate. Leave the value blank and Longbox counts what you paid. Leave what you paid blank and Longbox uses the
          original cover price. No other member ever sees your value or what you paid.
          What you paid helps build Longbox price data, anonymously; you can switch that off under Account.
        </p>
        {saveError ? <p className="note bad" role="alert">{saveError}</p> : null}
        <div>
          <button className="btn key" type="submit" disabled={saving}>{saving ? 'Saving' : 'Save to my collection'}</button>
        </div>
      </form>

      {noPhoto ? (
        <div className="panel stack" id="no-photo-help">
          <h2>No photo</h2>
          <p className="muted">Four ways to add books without taking a picture:</p>
          <ul className="defects">
            <li><span className="sev minor">1</span><span>One book: fill in the title and issue here and save.</span></li>
            <li><span className="sev minor">2</span><span>Several copies of it: set &quot;How many copies&quot; before you save.</span></li>
            <li><span className="sev minor">3</span><span>A whole run: <a href="/add/run">add several issues of one series at once</a>.</span></li>
            <li><span className="sev minor">4</span><span>A whole collection: <a href="/add/import">import a spreadsheet or another app&apos;s export</a>.</span></li>
          </ul>
        </div>
      ) : (
      <div className="panel stack" id="photo-tips">
        <h2>Photo tips</h2>
        <p className="muted">A clear photo of the front cover is all Longbox needs to fill in the details. The back cover and spine are for your own records and for buyers.</p>
        <ul className="defects">
          <li><span className="sev minor">1</span><span>Shoot in even light with no glare.</span></li>
          <li><span className="sev minor">2</span><span>Take the book out of its bag.</span></li>
          <li><span className="sev minor">3</span><span>Fill the frame and keep the edges visible.</span></li>
        </ul>
      </div>
      )}
    </section>
  )
}
