'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Cover } from '@/components/book-bits'
import { Score } from '@/components/score'
import { bookName } from '@/lib/books'
import { TIERS, answer, nextToCompare, scoreText, startSearch, tierLabel, type Search, type Tier } from '@/lib/ratings'
import { rateBook, removeRating } from './actions'

/** One comic in the member's collection, however many copies of it they own. */
export type Comic = {
  key: string
  bookId: string
  title: string
  issue: string
  publisher: string | null
  year: number | null
  photo: string | null
  stock: string | null
}

/** A rated comic, with its place in the list. `bookId` is null once the book has left the collection. */
export type RankedRow = Omit<Comic, 'bookId'> & { id: string; bookId: string | null; tier: Tier; score: number; place: number }

type Step =
  | { at: 'pick' }
  | { at: 'compare'; tier: Tier; search: Search; asked: number }
  | { at: 'done'; tier: Tier; score: number; place: number; total: number }

/** How many rows of the ranked list are drawn at first, and how many more each press adds. */
const STEP = 100

const questions = (count: number) => Math.max(1, Math.ceil(Math.log2(count + 1)))

export function RatingsBoard({
  rows,
  queue,
  waiting,
  owned,
  start,
  startTier,
}: {
  rows: RankedRow[]
  /** Comics in the collection with no rating yet, newest first. */
  queue: Comic[]
  /** How many comics have no rating yet, which can be more than `queue` holds. */
  waiting: number
  /** How many different comics the member owns. */
  owned: number
  /** The comic to rate first, when the member came from its page. */
  start: Comic | null
  startTier: Tier | null
}) {
  const router = useRouter()
  /** Where rating starts for a comic: straight into the questions when the first answer came with it and there is something to compare with. */
  const opening = (comic: Comic | null, tier: Tier | null): Step => {
    const against = comic && tier ? rows.filter((r) => r.tier === tier && r.key !== comic.key).length : 0
    return comic && tier && against ? { at: 'compare', tier, search: startSearch(against), asked: 1 } : { at: 'pick' }
  }
  const [now, setNow] = useState<Comic | null>(start ?? queue[0] ?? null)
  const [step, setStep] = useState<Step>(() => opening(start, startTier))
  const [skipped, setSkipped] = useState<string[]>([])
  const [find, setFind] = useState('')
  const [shownRows, setShownRows] = useState(STEP)
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()
  const panel = useRef<HTMLElement>(null)

  /** The other comics in a tier, best first: what the comic being rated is compared with. */
  const rivals = (tier: Tier) => rows.filter((r) => r.tier === tier && r.key !== now?.key)
  const mine = now ? rows.find((r) => r.key === now.key) : undefined

  function save(tier: Tier, position: number, comic = now) {
    if (!comic) return
    startSaving(async () => {
      setProblem(null)
      const result = await rateBook(comic.bookId, tier, position)
      if (result.error || result.score === undefined) {
        setProblem(result.error ?? 'That rating could not be saved. Try again.')
        setStep({ at: 'pick' })
        return
      }
      setStep({ at: 'done', tier, score: result.score, place: result.place ?? 1, total: result.total ?? 1 })
    })
  }

  /** The member has said how they liked it: ask the first comparison, or save at once when there is nothing to compare with. */
  function choose(tier: Tier) {
    const search = startSearch(rivals(tier).length)
    if (nextToCompare(search) === null) save(tier, 0)
    else setStep({ at: 'compare', tier, search, asked: 1 })
  }

  function decide(verdict: 'better' | 'worse' | 'same') {
    if (step.at !== 'compare') return
    const index = nextToCompare(step.search)
    if (index === null) return
    const search = answer(step.search, index, verdict)
    if (nextToCompare(search) === null) save(step.tier, search.low)
    else setStep({ ...step, search, asked: step.asked + 1 })
  }

  function rate(comic: Comic | null) {
    setNow(comic)
    setStep({ at: 'pick' })
    setProblem(null)
    setFind('')
    panel.current?.scrollIntoView({ block: 'nearest' })
  }

  /** The next comic with no rating, passing over the one just handled and any the member skipped. */
  function next(skip: boolean) {
    const passed = skip && now ? [...skipped, now.key] : skipped
    const left = queue.filter((c) => c.key !== now?.key)
    const pick = left.find((c) => !passed.includes(c.key)) ?? null
    // Once everything has been skipped, start round again.
    setSkipped(pick ? passed : [])
    rate(pick ?? left[0] ?? null)
  }

  function remove(row: RankedRow) {
    setProblem(null)
    startSaving(async () => {
      const result = await removeRating(row.id)
      if (result.error) setProblem(result.error)
      else if (now?.key === row.key) setStep({ at: 'pick' })
    })
  }

  // Arriving from a book's page, which names the comic and may carry the first answer. The page stays in
  // memory between visits, so each arrival is taken up as it comes, not only the first time.
  const arrival = start ? `${start.key}|${startTier ?? ''}` : ''
  const [seen, setSeen] = useState(arrival)
  if (seen !== arrival) {
    setSeen(arrival)
    if (start) {
      setNow(start)
      setStep(opening(start, startTier))
      setProblem(null)
      setFind('')
    }
  }
  const taken = useRef('')
  useEffect(() => {
    if (!start || taken.current === arrival) return
    taken.current = arrival
    // With nothing in that tier to compare with, the answer given on the book's page is the whole rating.
    if (startTier && !rows.some((r) => r.tier === startTier && r.key !== start.key)) save(startTier, 0, start)
    // The address goes back to the plain page, so coming back or reloading does not ask again.
    router.replace('/ratings', { scroll: false })
    // Once per arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival])

  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const everything: Comic[] = [...queue, ...rows.flatMap((r) => (r.bookId ? [{ ...r, bookId: r.bookId }] : []))]
  const found = words.length ? everything.filter((c) => words.every((w) => `${c.title} #${c.issue} ${c.publisher ?? ''} ${c.year ?? ''}`.toLowerCase().includes(w))).slice(0, 8) : []
  const versus = step.at === 'compare' ? rivals(step.tier)[nextToCompare(step.search) ?? 0] : undefined

  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="stack">
        <h1>My ratings</h1>
        <p className="muted">
          Say whether you liked a comic, then pick between it and ones you have already rated. Longbox turns your picks
          into a score out of 10 and a ranked list, so you never have to choose a number. Only you can see your ratings.
        </p>
      </div>

      <section className="box rate" id="rate" ref={panel} aria-live="polite">
        {problem ? <p className="note bad" role="alert">{problem}</p> : null}
        {!now ? (
          <p className="muted" id="rate-empty">
            {owned === 0 ? (
              <>Your collection is empty. <Link href="/add">Add a book</Link>, then come back to rate it.</>
            ) : (
              'You have rated every comic in your collection. Press Rate again beside one to change where it sits.'
            )}
          </p>
        ) : step.at === 'done' ? (
          <div className="rate-done" id="rate-done">
            <Score score={step.score} tier={step.tier} big />
            <div className="stack">
              <h3>{bookName(now)}</h3>
              <p>
                <b>{scoreText(step.score)} out of 10.</b> No. {step.place.toLocaleString('en-US')} of {step.total.toLocaleString('en-US')} {step.total === 1 ? 'comic' : 'comics'} you have rated.
              </p>
              <p className="muted small">
                {step.total === 1
                  ? 'Scores settle as you rate more: each new comic is placed among the ones already here.'
                  : 'The scores of the comics around it have moved to make room.'}
              </p>
              <div className="acts">
                {queue.some((c) => c.key !== now.key) ? (
                  <button className="btn key" type="button" id="rate-next" onClick={() => next(false)}>Rate the next one</button>
                ) : null}
                <a className="btn ghost" href="#ranked">See my list</a>
              </div>
            </div>
          </div>
        ) : step.at === 'compare' && versus ? (
          <div className="stack" id="rate-compare" style={{ gap: 12 }}>
            <div>
              <h3>Which did you like more?</h3>
              <p className="muted small">
                Question {step.asked} of about {Math.max(step.asked, questions(rivals(step.tier).length))} · You said: {tierLabel(step.tier)}
              </p>
            </div>
            <div className="versus">
              <button type="button" className="vs" id="pick-new" disabled={saving} onClick={() => decide('better')}>
                <Cover book={now} src={now.photo} stock={now.stock} />
                <b>{bookName(now)}</b>
              </button>
              <span className="vs-or" aria-hidden="true">or</span>
              <button type="button" className="vs" id="pick-old" disabled={saving} onClick={() => decide('worse')}>
                <Cover book={versus} src={versus.photo} stock={versus.stock} />
                <b>{bookName(versus)}</b>
                <span className="muted small">Your rating: {scoreText(versus.score)}</span>
              </button>
            </div>
            <div className="acts">
              <button className="btn ghost small" type="button" id="pick-same" disabled={saving} onClick={() => decide('same')}>Too close to call</button>
              <button className="link small" type="button" disabled={saving} onClick={() => setStep({ at: 'pick' })}>Start over</button>
            </div>
          </div>
        ) : (
          <div className="rate-pick" id="rate-pick">
            <div className="rate-cover"><Cover book={now} src={now.photo} stock={now.stock} /></div>
            <div className="stack" style={{ gap: 12 }}>
              <div>
                <p className="lbl">{mine ? 'Rate it again' : 'Rate this comic'}</p>
                <h3>{bookName(now)}</h3>
                <p className="muted small">
                  {[now.publisher, now.year].filter(Boolean).join(' · ')}
                  {mine ? `${now.publisher || now.year ? ' · ' : ''}Your rating now: ${scoreText(mine.score)}` : ''}
                </p>
              </div>
              <div className="tiers" role="group" aria-label="How was it?">
                {TIERS.map((t) => (
                  <button key={t.id} type="button" className={`choice t${t.id}`} id={`tier-${t.id}`} disabled={saving} onClick={() => choose(t.id)}>
                    {t.label}
                  </button>
                ))}
              </div>
              <p className="muted small">{saving ? 'Saving your rating' : 'Next come a few quick "which did you like more?" picks against comics you have rated.'}</p>
              <div className="acts">
                {queue.some((c) => c.key !== now.key) ? (
                  <button className="btn ghost small" type="button" id="rate-skip" disabled={saving} onClick={() => next(true)}>
                    {mine ? 'Leave it as it is' : 'Skip this one'}
                  </button>
                ) : null}
                <span className="muted small" id="rate-left">
                  {waiting.toLocaleString('en-US')} of your {owned.toLocaleString('en-US')} {owned === 1 ? 'comic' : 'comics'} not rated yet
                </span>
              </div>
            </div>
          </div>
        )}
        {owned > 1 ? (
          <div className="rate-find">
            <label className="lbl" htmlFor="rate-find">Rate a different comic</label>
            <input id="rate-find" type="search" placeholder="Search your collection by title or issue" value={find} onChange={(e) => setFind(e.target.value)} autoComplete="off" />
            {words.length ? (
              found.length ? (
                <ul className="found" id="rate-found">
                  {found.map((c) => (
                    <li key={c.key}>
                      <button type="button" className="link" onClick={() => rate(c)}>{bookName(c)}</button>
                      <span className="muted small">{[c.publisher, c.year].filter(Boolean).join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small" id="rate-found">No comic in your collection matches.</p>
              )
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="stack" id="ranked" style={{ gap: 10 }}>
        <div className="toolbar">
          <h2>My ranked list</h2>
          <span className="muted small">{rows.length.toLocaleString('en-US')} rated</span>
        </div>
        {rows.length === 0 ? (
          <p className="empty">Nothing rated yet. Your comics appear here, best first, as you rate them.</p>
        ) : (
          <ol className="ranked">
            {rows.slice(0, shownRows).map((r) => (
              <li key={r.id} data-key={r.key}>
                <span className="place num">{r.place}</span>
                <span className="mini"><Cover book={r} src={r.photo} stock={r.stock} /></span>
                <span className="who">
                  {r.bookId ? <Link href={`/book/${r.bookId}`}>{bookName(r)}</Link> : <b>{bookName(r)}</b>}
                  <span className="muted small">
                    {[tierLabel(r.tier), r.publisher, r.year, r.bookId ? null : 'No longer in your collection'].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <Score score={r.score} tier={r.tier} />
                <span className="acts">
                  {r.bookId ? (
                    <button className="btn ghost small" type="button" disabled={saving} onClick={() => rate({ ...r, bookId: r.bookId! })}>Rate again</button>
                  ) : null}
                  <button className="link small" type="button" disabled={saving} onClick={() => remove(r)} aria-label={`Remove the rating of ${bookName(r)}`}>Remove</button>
                </span>
              </li>
            ))}
          </ol>
        )}
        {rows.length > shownRows ? (
          <p><button className="btn" type="button" id="more-rated" onClick={() => setShownRows(shownRows + STEP)}>Show more</button></p>
        ) : null}
      </section>
    </div>
  )
}
