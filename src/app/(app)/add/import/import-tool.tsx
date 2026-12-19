'use client'

import Link from 'next/link'
import { useMemo, useRef, useState } from 'react'
import { conditionText, money } from '@/lib/books'
import {
  FIELDS, IMPORT_FILE_BYTES, IMPORT_LIMIT, IMPORT_ROWS, cellText, copyCount, guessColumns, ownKey, parseDelimited, planImport, seriesOf, settleRuns,
  type Cell, type ColumnMap, type Field, type ImportBook,
} from '@/lib/import'
import { importBooks } from './actions'

/** How many books are sent to be saved at a time. */
const PART = 250
/** How many books the review lists. The rest are counted. */
const SHOWN = 100

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** A file's bytes as text. Excel's older "CSV" is not UTF-8, so that is tried second. */
function decode(bytes: ArrayBuffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

type Phase = 'pick' | 'review' | 'saving' | 'done'

export function ImportTool({ owned, runTitles }: { owned: string[]; runTitles: string[] }) {
  const [phase, setPhase] = useState<Phase>('pick')
  const [rows, setRows] = useState<Cell[][]>([])
  const [source, setSource] = useState('')
  const [problem, setProblem] = useState('')
  const [reading, setReading] = useState(false)
  const [pasted, setPasted] = useState('')
  const [header, setHeader] = useState(true)
  const [map, setMap] = useState<ColumnMap>({})
  const [extra, setExtra] = useState(false)
  const [saved, setSaved] = useState(0)
  const [savedKeys, setSavedKeys] = useState<string[]>([])
  const [stuck, setStuck] = useState('')
  const [result, setResult] = useState<{ books: number; series: number } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [goal, setGoal] = useState(0)
  // The import being saved: its parts, how far it has got, and what it has saved.
  const job = useRef<{ parts: ImportBook[][]; next: number; done: number; keys: string[]; series: string[] } | null>(null)

  const have = useMemo(() => new Set([...owned, ...savedKeys]), [owned, savedKeys])

  // Everything the review shows comes from the rows, the columns chosen and what the member has.
  const plan = useMemo(() => {
    const read = planImport(rows, map, { header })
    const books = settleRuns(read.books, runTitles)
    const fresh: ImportBook[] = []
    const dupes: ImportBook[] = []
    for (const b of books) (have.has(ownKey(b)) ? dupes : fresh).push(b)
    const chosen = extra ? books : fresh
    // A file with more books than one import takes: the first ones now, the rest on the next pass.
    const ready: ImportBook[] = []
    let total = 0
    for (const b of chosen) {
      if (total + b.copies > IMPORT_LIMIT) break
      ready.push(b)
      total += b.copies
    }
    return { ...read, books, ready, total, dupes, over: copyCount(chosen) - total, series: seriesOf(ready) }
  }, [rows, map, header, runTitles, have, extra])

  function open(cells: Cell[][], name: string) {
    if (!cells.length) return setProblem('That file has no rows in it.')
    const guess = guessColumns(cells[0])
    setRows(cells.slice(0, IMPORT_ROWS))
    setHeader(guess.header)
    setMap(guess.map)
    setSource(name)
    setProblem('')
    setExtra(false)
    setSaved(0)
    setStuck('')
    setResult(null)
    job.current = null
    setPhase('review')
  }

  async function take(file: File | undefined) {
    if (!file) return
    setProblem('')
    const name = file.name.toLowerCase()
    if (file.size > IMPORT_FILE_BYTES) return setProblem('That file is larger than 10 MB. Split it into smaller files and import them one at a time.')
    if (/\.(xls|numbers|ods|pdf)$/.test(name)) return setProblem('Longbox reads Excel (.xlsx) and CSV files. Open the file and save it as .xlsx or CSV, then choose it again.')
    setReading(true)
    try {
      if (/\.xls[xm]$/.test(name)) {
        const { readSheet } = await import('read-excel-file/web-worker')
        open((await readSheet(file)) as Cell[][], file.name)
      } else {
        open(parseDelimited(decode(await file.arrayBuffer())), file.name)
      }
    } catch (error) {
      console.error('Could not read the file', error)
      setProblem('Longbox could not read that file. Save it as CSV or Excel (.xlsx) and try again.')
    } finally {
      setReading(false)
      if (input.current) input.current.value = ''
    }
  }

  const choose = (field: Field, value: string) =>
    setMap((m) => {
      const next = { ...m }
      if (value === '') delete next[field]
      else next[field] = Number(value)
      return next
    })

  async function save() {
    // The job is fixed when saving starts: its parts are cut once, so "Try again" after a
    // failure sends only the parts that were not saved, whatever the page shows by then.
    if (!job.current) {
      const parts: ImportBook[][] = []
      let part: ImportBook[] = []
      let size = 0
      for (const b of plan.ready) {
        if (part.length && (size + b.copies > PART || part.length >= PART)) {
          parts.push(part)
          part = []
          size = 0
        }
        part.push(b)
        size += b.copies
      }
      if (part.length) parts.push(part)
      job.current = { parts, next: 0, done: 0, keys: [], series: plan.series.map((s) => s.key) }
      setGoal(plan.total)
      setSaved(0)
    }
    const work = job.current
    setPhase('saving')
    setStuck('')
    while (work.next < work.parts.length) {
      const books = work.parts[work.next]
      const last = work.next === work.parts.length - 1 ? { series: work.series.slice(0, 3) } : undefined
      let answer: { added: number; error: string | null }
      try {
        answer = await importBooks({ books, last })
      } catch {
        answer = { added: 0, error: 'The connection dropped.' }
      }
      if (answer.error) {
        const total = work.parts.reduce((sum, p) => sum + copyCount(p), 0)
        setStuck(`${answer.error} ${work.done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} books are saved; the rest are not.`)
        return
      }
      work.done += answer.added
      work.keys.push(...books.map(ownKey))
      work.next++
      setSaved(work.done)
    }
    setSavedKeys((k) => [...k, ...work.keys])
    setResult({ books: work.done, series: work.series.length })
    job.current = null
    setPhase('done')
  }

  function startOver() {
    // Books a stopped import did save are in the collection now, and count as owned from here on.
    const kept = job.current?.keys ?? []
    if (kept.length) setSavedKeys((k) => [...k, ...kept])
    job.current = null
    setRows([])
    setSource('')
    setPasted('')
    setProblem('')
    setStuck('')
    setSaved(0)
    setPhase('pick')
  }

  if (phase === 'pick') {
    return (
      <section className="import-pick">
        <div className="panel form" id="import-pick">
          <h2>1. Choose your file</h2>
          <p className="muted">An Excel file (.xlsx) or a CSV file, with one row for each book and a heading on each column.</p>
          {problem ? <p className="note bad" role="alert">{problem}</p> : null}
          <div className="acts">
            <button className="btn key" type="button" disabled={reading} onClick={() => input.current?.click()}>{reading ? 'Reading the file' : 'Choose a file'}</button>
            <input ref={input} id="import-file" type="file" hidden accept=".csv,.tsv,.txt,.xlsx,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={reading} onChange={(e) => take(e.target.files?.[0])} />
            <a className="btn ghost" href="/longbox-import-template.csv" download>Download a blank template</a>
          </div>
          <details id="import-paste">
            <summary>Or paste a list</summary>
            <div className="form" style={{ marginTop: 10 }}>
              <div className="field">
                <label htmlFor="import-text">One book on each line</label>
                <textarea id="import-text" rows={7} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={'Amazing Spider-Man #300\nSaga #1\nIron Man #55'} />
                <span className="muted small">Lines copied from a spreadsheet work too, headings included.</span>
              </div>
              <div><button className="btn" type="button" disabled={!pasted.trim()} onClick={() => open(parseDelimited(pasted), 'your pasted list')}>Read this list</button></div>
            </div>
          </details>
        </div>
        <div className="panel stack" id="import-help">
          <h2>What Longbox reads</h2>
          <p className="muted">
            The series title and issue number are all it needs. It also takes the publisher, year, variant cover, condition or grade,
            what you paid and when, cover price, your own value, how many copies, who signed it, the box it is in, and notes.
          </p>
          <ul className="defects">
            <li><span className="sev minor">CLZ</span><span>In CLZ Comics, sync to CLZ Cloud, then use Export to CSV on the CLZ website with every column included.</span></li>
            <li><span className="sev minor">LOCG</span><span>In League of Comic Geeks, export your collection from Bulk Import / Export.</span></li>
            <li><span className="sev minor">Sheet</span><span>From Excel, Google Sheets or Numbers, the file as it is, or saved as CSV. Any column names: you can match them on the next step.</span></li>
          </ul>
        </div>
      </section>
    )
  }

  if (phase === 'done' && result) {
    return (
      <section className="panel stack" id="import-done">
        <h2>Import finished</h2>
        <p className="note good" role="status">
          Added {count(result.books, 'book')} in {count(result.series, 'series', 'series')} to your collection.
        </p>
        <p className="muted">
          Longbox is matching your biggest series to its catalog now, to show missing issues and stock covers. For the
          others, open the Series page and press &quot;Match my series to the catalog&quot;. It can take a few rounds for a large
          collection.
        </p>
        <div className="acts">
          <Link className="btn key" href="/series">See your series</Link>
          <Link className="btn" href="/shelf">Go to your collection</Link>
          <button className="btn ghost" type="button" onClick={startOver}>Import another file</button>
        </div>
      </section>
    )
  }

  const columns = (rows[0] ?? []).map((cell, i) => ({ i, name: header ? cellText(cell) || `Column ${i + 1}` : `Column ${i + 1}` }))
  const sample = rows[header ? 1 : 0] ?? []
  // While an import is being saved, or has stopped part-way, what it covers cannot be changed.
  const locked = phase === 'saving'
  const busy = locked && !stuck
  const needsTitle = map.title === undefined

  return (
    <section className="form" id="import-review">
      <div className="panel form">
        <h2>2. Check what Longbox found</h2>
        <p className="muted small">From {source}: {count(rows.length - (header ? 1 : 0), 'row')}.</p>
        {needsTitle ? (
          <p className="note bad" role="alert">Longbox could not tell which column holds the series title. Choose it under &quot;Columns&quot; below.</p>
        ) : null}
        <div className="tiles three" id="import-counts">
          <div className="tile"><b id="import-ready">{plan.total.toLocaleString('en-US')}</b>{plan.total === 1 ? 'book' : 'books'} ready to import, in {count(plan.series.length, 'series', 'series')}</div>
          <div className="tile"><b id="import-dupes">{copyCount(plan.dupes).toLocaleString('en-US')}</b>already in your collection{extra ? ', added as extra copies' : ', left out'}</div>
          <div className="tile"><b id="import-skipped">{plan.skipped.length.toLocaleString('en-US')}</b>{plan.skipped.length === 1 ? 'row' : 'rows'} Longbox cannot use</div>
        </div>
        {plan.over > 0 ? (
          <p className="note" id="import-over">
            This file has {plan.over.toLocaleString('en-US')} more books than one import takes ({IMPORT_LIMIT.toLocaleString('en-US')}). Import these, then choose the same file again: the books already saved are left out and the rest come in.
          </p>
        ) : null}
        {plan.noIssue > 0 ? <p className="note" id="import-noissue">{count(plan.noIssue, 'row has', 'rows have')} no issue number and will be saved as #1.</p> : null}
        {plan.gradeUnread > 0 ? <p className="note" id="import-badgrade">Longbox could not read the condition on {count(plan.gradeUnread, 'row')}. Those books will be saved without one.</p> : null}
        {plan.copiesCut > 0 ? <p className="note">{count(plan.copiesCut, 'row asks', 'rows ask')} for more than 25 copies. Longbox adds 25 of each.</p> : null}

        <details id="import-columns" open={needsTitle}>
          <summary><b>Columns</b> <span className="muted small">which column of your file is used for what</span></summary>
          <div className="form" style={{ marginTop: 10 }}>
            <label className="check">
              <input id="import-header" type="checkbox" checked={header} disabled={locked} onChange={(e) => setHeader(e.target.checked)} />
              <span>The first row of my file is column headings</span>
            </label>
            <div className="scroll-x">
              <table className="data" id="import-map">
                <thead><tr><th>Longbox uses</th><th>Column in your file</th><th>First book</th></tr></thead>
                <tbody>
                  {FIELDS.map(({ field, label, hint, required }) => (
                    <tr key={field}>
                      <td><label htmlFor={`col-${field}`}><b>{label}</b>{required ? ' (needed)' : ''}</label>{hint ? <><br /><span className="muted small">{hint}</span></> : null}</td>
                      <td>
                        <select id={`col-${field}`} value={map[field] ?? ''} disabled={locked} onChange={(e) => choose(field, e.target.value)}>
                          <option value="">Not in my file</option>
                          {columns.map((c) => <option key={c.i} value={c.i}>{c.name}</option>)}
                        </select>
                      </td>
                      <td className="muted">{map[field] === undefined ? '' : cellText(sample[map[field] as number]).slice(0, 40)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>

        {plan.skipped.length ? (
          <details id="import-left-out">
            <summary><b>{count(plan.skipped.length, 'row')} left out</b> <span className="muted small">and why</span></summary>
            <ul className="plain small" style={{ marginTop: 8 }}>
              {plan.skipped.slice(0, 200).map((s) => <li key={s.row}>Row {s.row}: {s.why}{s.text ? <span className="muted"> ({s.text})</span> : null}</li>)}
              {plan.skipped.length > 200 ? <li className="muted">and {count(plan.skipped.length - 200, 'more row')}</li> : null}
            </ul>
          </details>
        ) : null}

        {plan.dupes.length ? (
          <label className="check">
            <input id="import-extra" type="checkbox" checked={extra} disabled={locked} onChange={(e) => setExtra(e.target.checked)} />
            <span><b>Add books I already have as extra copies</b><br /><span className="muted">Left unticked, a book already in your collection is left out, so importing the same file twice adds nothing.</span></span>
          </label>
        ) : null}
      </div>

      {plan.ready.length ? (
        <div className="panel form">
          <h2>The books</h2>
          <p className="muted small" id="import-series">
            {plan.series.slice(0, 8).map((s) => `${s.title} (${s.books})`).join(', ')}
            {plan.series.length > 8 ? `, and ${count(plan.series.length - 8, 'more series', 'more series')}` : ''}
          </p>
          <div className="scroll-x">
            <table className="data" id="import-books">
              <thead><tr><th>Series</th><th>Issue</th><th>Variant</th><th>Publisher</th><th>Year</th><th>Condition</th><th className="r">Paid</th><th className="r">Copies</th></tr></thead>
              <tbody>
                {plan.ready.slice(0, SHOWN).map((b) => (
                  <tr key={b.row}>
                    <td>{b.title}</td>
                    <td>#{b.issue}</td>
                    <td>{b.variant}</td>
                    <td>{b.publisher}</td>
                    <td>{b.year ?? ''}</td>
                    <td>{b.grade === null ? '' : conditionText(b.grade, b.certified ? 'certified' : 'owner')}</td>
                    <td className="r">{b.paidCents ? money(b.paidCents) : ''}</td>
                    <td className="r">{b.copies}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {plan.ready.length > SHOWN ? <p className="muted small">Showing the first {SHOWN} of {count(plan.ready.length, 'row')}. All of them will be imported.</p> : null}
        </div>
      ) : (
        <p className="note" id="import-nothing">
          {needsTitle ? 'Choose the series title column to see the books.' : plan.dupes.length ? 'Every book in this file is already in your collection.' : 'Longbox found no books in this file.'}
        </p>
      )}

      <div className="panel form" id="import-go">
        {stuck ? <p className="note bad" role="alert" id="import-stuck">{stuck}</p> : null}
        {phase === 'saving' ? (
          <div className="stack" role="status">
            <p><b>{stuck ? 'Stopped' : 'Saving your books'}</b>: {saved.toLocaleString('en-US')} of {goal.toLocaleString('en-US')}</p>
            <progress id="import-progress" max={goal || 1} value={saved} />
            {stuck ? null : <p className="muted small">Keep this page open until it finishes.</p>}
          </div>
        ) : null}
        <div className="acts">
          <button className="btn key" id="import-save" type="button" disabled={busy || (!locked && plan.total === 0)} onClick={save}>
            {busy ? 'Saving' : stuck ? 'Try again' : `Import ${count(plan.total, 'book')}`}
          </button>
          <button className="btn ghost" type="button" disabled={busy} onClick={startOver}>Choose another file</button>
        </div>
        <p className="muted small">
          Each book is saved on its own, with no photos. A grade in the file is shown as one of Longbox&apos;s five conditions, unless the file says a grading company graded it. You can edit or delete any book afterwards.
        </p>
      </div>
    </section>
  )
}
