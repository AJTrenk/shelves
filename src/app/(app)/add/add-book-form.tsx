'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { MarksPicker, NO_MARKS, PublisherPicker, VariantPicker, variantValue } from '@/components/book-fields'
import { DefectList, Stamp } from '@/components/book-bits'
import { formatGrade, gradeLabel, priceInput, SCALE, type GradeResult, tidyPublisher } from '@/lib/books'
import { titleKey } from '@/lib/series'
import { PHOTO_BUCKET } from '@/lib/env'
import { preparePhoto, turnBy, turnPhoto } from '@/lib/photo'
import { createClient } from '@/lib/supabase/client'
import { addBook } from './actions'

const SLOTS = [
  { key: 'front', title: 'Front cover', hint: 'Needed for AI' },
  { key: 'back', title: 'Back cover', hint: 'Optional' },
  { key: 'spine', title: 'Spine', hint: 'Optional' },
] as const
type SlotKey = (typeof SLOTS)[number]['key']
type Photo = { blob: Blob; preview: string }

const BLANK = { title: '', issue: '', publisher: '', variant: '', year: '', coverPrice: '', value: '', paid: '', boughtOn: '', legacy: '', runYear: '' }

/** Shrinks a phone photo to a size that uploads fast and that Claude reads well, and stands it upright. */
async function shrink(file: File): Promise<Photo> {
  const blob = await preparePhoto(file)
  return { blob, preview: URL.createObjectURL(blob) }
}

export function AddBookForm({
  userId,
  aiLeft,
  aiLimit,
  readLimit,
  unlimited,
  known,
  mySeries = [],
}: {
  /** The series the member already has books of. */
  mySeries?: { title: string; key: string; books: number }[]
  userId: string
  aiLeft: number
  /** AI grades and cover reads the member's plan gives them each month. */
  aiLimit: number
  readLimit: number
  /** The account has no monthly AI limits. */
  unlimited: boolean
  /** Details already known, for a book coming from the wishlist or another copy of one already owned. */
  known: { title: string; issue: string; publisher: string; year: string }
}) {
  const [photos, setPhotos] = useState<Partial<Record<SlotKey, Photo>>>({})
  // Adding without a picture: the photo slots and the AI steps that need a photo are put away.
  const [noPhoto, setNoPhoto] = useState(false)
  const [fields, setFields] = useState({ ...BLANK, ...known })
  // 'later' (save ungraded), 'ai' (use the estimate) or a grade the member picked.
  const [gradeChoice, setGradeChoice] = useState('later')
  const [certified, setCertified] = useState(false)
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
  const [result, setResult] = useState<GradeResult | null>(null)
  const [left, setLeft] = useState(aiLeft)
  const [grading, setGrading] = useState(false)
  const [reading, setReading] = useState(false)
  const [readNote, setReadNote] = useState<{ good: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [gradeError, setGradeError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const router = useRouter()

  function skipPhotos() {
    setNoPhoto(true)
    setPhotos({})
    setResult(null)
    setReadNote(null)
    setGradeChoice((choice) => (choice === 'ai' ? 'later' : choice))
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
      // A new photo makes the old estimate stale.
      setReadNote(null)
      setResult(null)
      setGradeChoice((g) => (g === 'ai' ? 'later' : g))
      setGradeError(null)
    } catch {
      setGradeError('That photo could not be read. Try a JPEG or PNG.')
    }
  }

  /** Fills in what Claude read from the cover, without overwriting what the member typed. */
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

  /** Reads the title, issue, publisher and year from the front cover. No grade, and no AI grade used. */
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

  async function grade() {
    if (!photos.front) return setGradeError('Add a front cover photo first.')
    setGrading(true)
    setGradeError(null)
    setResult(null)
    const body = new FormData()
    for (const { key } of SLOTS) if (photos[key]) body.set(key, photos[key].blob, `${key}.jpg`)
    for (const key of ['title', 'issue', 'publisher', 'year'] as const) body.set(key, fields[key])
    request.current = new AbortController()
    try {
      const response = await fetch('/api/grade', { method: 'POST', body, signal: request.current.signal })
      const data = await response.json()
      if (typeof data.left === 'number') setLeft(data.left)
      if (!response.ok) return setGradeError(data.message ?? 'The estimate did not finish. Try again.')
      const estimate = data as GradeResult
      setResult(estimate)
      setGradeChoice('ai')
      fillFrom(estimate.identified)
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setGradeError('The estimate did not finish. Check your connection and try again.')
    } finally {
      setGrading(false)
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!fields.title.trim()) return setSaveError('Add a title first.')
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
        grading: gradeChoice === 'later' || gradeChoice === 'ai' ? gradeChoice : 'own',
        ownGrade: gradeChoice === 'later' || gradeChoice === 'ai' ? null : Number(gradeChoice),
        certified,
        aiGradeId: result?.id ?? null,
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
        setGradeChoice('later')
        setCertified(false)
        setResult(null)
        setGradeError(null)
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
            of the issue, marked as stock. You can add your own photos from the book&apos;s page at any time; an AI grade
            needs one.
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
          <button className="btn" type="button" onClick={readCover} disabled={reading || grading}>
            {reading ? 'Reading the cover' : 'Read the cover'}
          </button>
          <button className="btn key" type="button" onClick={grade} disabled={grading || reading || left <= 0}>Identify and grade</button>
          <span className="muted small">{unlimited ? 'Unlimited AI grades' : `${left} of ${aiLimit} AI grades left this month`}</span>
        </div>
        <p className="muted small">
          Read the cover fills in the title, issue, publisher, year and original cover price from your photo. It does not grade the book and
          does not use an AI grade. {unlimited ? 'Your account reads as many covers as you like.' : `Your plan reads ${readLimit} covers a month.`}
        </p>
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
        <div className="field copies">
          <label htmlFor="a-copies">How many copies</label>
          <div className="stepper">
            <button className="btn ghost" type="button" aria-label="One copy fewer" disabled={howMany <= 1} onClick={() => setCopies(String(howMany - 1))}>-</button>
            <input id="a-copies" type="number" min={1} max={25} step={1} inputMode="numeric" value={copies} onChange={(e) => setCopies(e.target.value)} onBlur={() => setCopies(String(howMany))} />
            <button className="btn ghost" type="button" aria-label="One copy more" disabled={howMany >= 25} onClick={() => setCopies(String(howMany + 1))}>+</button>
          </div>
          {howMany > 1 ? (
            <p className="muted small" id="copies-note">
              Saves {howMany} books with these details, {fields.paid ? 'each at the price you paid, ' : ''}so you can grade, price or sell each one on its own later.
              {gradeChoice === 'ai' ? ' The AI estimate is for the copy in your photos; the other copies are saved ungraded.' : ''}
            </p>
          ) : null}
        </div>
        <p className="muted small">
          Once Longbox sets a recommended price for this book, your collection value uses that. Until then it uses
          your estimate. Leave the value blank and Longbox counts what you paid. Leave what you paid blank and Longbox uses the
          original cover price. No other member ever sees your value or what you paid.
          What you paid helps build Longbox price data, anonymously; you can switch that off under Account.
        </p>
        <div className="field">
          <label htmlFor="a-own">Grade</label>
          <select id="a-own" value={gradeChoice} onChange={(e) => setGradeChoice(e.target.value)}>
            <option value="later">Grade it later</option>
            <option value="ai" disabled={!result}>
              {result ? 'Use the AI estimate' : 'Use the AI estimate (choose Identify and grade first)'}
            </option>
            {SCALE.map((g) => (
              <option key={g} value={g}>{formatGrade(g)} {gradeLabel(g)} (my own grade)</option>
            ))}
          </select>
        </div>
        {gradeChoice === 'later' ? (
          <p className="muted small">The book is saved without a grade. You can grade it any time from its page.</p>
        ) : null}
        {gradeChoice !== 'later' && gradeChoice !== 'ai' ? (
          <label className="check">
            <input type="checkbox" checked={certified} onChange={(e) => setCertified(e.target.checked)} />
            <span>This grade is printed on a third-party grading case, such as CGC or CBCS.</span>
          </label>
        ) : null}
        {saveError ? <p className="note bad" role="alert">{saveError}</p> : null}
        <div>
          <button className="btn" type="submit" disabled={saving || grading}>{saving ? 'Saving' : 'Save to my collection'}</button>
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
      <div className="panel" aria-live="polite">
        <h2 style={{ marginBottom: 12 }}>Estimated grade</h2>
        {grading ? (
          <div className="result">
            <div className="busy"><span className="spin" aria-hidden="true" /><b>Looking at your photos</b></div>
            <p className="muted">This can take up to a minute. Claude is checking the spine, corners and cover surface.</p>
            <button className="btn ghost small" type="button" onClick={() => request.current?.abort()}>Stop</button>
          </div>
        ) : result ? (
          <div className="result">
            <Stamp grade={result.grade} big />
            <p><b>Likely range {formatGrade(result.low)} to {formatGrade(result.high)}.</b> {result.summary}</p>
            {result.defects.length ? <DefectList defects={result.defects} /> : <p className="muted">No visible defects found in these photos.</p>}
            {result.photoNotes ? <p className="note">{result.photoNotes}</p> : null}
            <p className="note">
              This is an AI estimate from photos, not a certified grade. Photos can hide restoration, pressing and
              interior page problems.
            </p>
          </div>
        ) : (
          <div className="result">
            {gradeError ? <p className="note bad" role="alert">{gradeError}</p> : null}
            <p className="muted">
              Add a front cover photo and choose Identify and grade. You get a grade, a likely range and the defects
              found, each tied to a part of the book.
            </p>
            <ul className="defects">
              <li><span className="sev minor">1</span><span>Shoot in even light with no glare.</span></li>
              <li><span className="sev minor">2</span><span>Take the book out of its bag.</span></li>
              <li><span className="sev minor">3</span><span>Fill the frame and keep the edges visible.</span></li>
            </ul>
          </div>
        )}
      </div>
      )}
    </section>
  )
}
