import { PLAIN_VARIANT, SCALE, snapToScale, tidyPublisher } from '@/lib/books'
import { issueKey, splitVolume, titleKey, withVolume } from '@/lib/series'

// Reading a member's spreadsheet, or another comic app's export, into books.
// Pure logic: the same code reads the file in the browser to show what it
// found, and checks every book again on the server before it is saved.

/** What a cell can hold: text from a CSV, or a number, date or tick from an Excel sheet. */
export type Cell = string | number | boolean | Date | null | undefined

/** The most books one import saves. A longer file is imported in passes. */
export const IMPORT_LIMIT = 5000
/** The most copies one row can stand for, the same as Add a book. */
export const IMPORT_COPIES = 25
/** The largest file read, in bytes. */
export const IMPORT_FILE_BYTES = 10 * 1024 * 1024
/** The most rows read from one file. */
export const IMPORT_ROWS = 40_000

export type Field =
  | 'title' | 'issue' | 'variant' | 'publisher' | 'year' | 'date' | 'runYear' | 'grade' | 'grader'
  | 'paid' | 'boughtOn' | 'coverPrice' | 'value' | 'quantity' | 'signedBy' | 'note' | 'box' | 'character' | 'status'

/**
 * Each thing Longbox can take from a file, with the column headings it is
 * known by in CLZ Comics, League of Comic Geeks and home-made spreadsheets.
 * Headings are compared in plain form (letters and digits only), best first.
 */
export const FIELDS: { field: Field; label: string; hint?: string; required?: boolean; names: string[] }[] = [
  { field: 'title', label: 'Series title', required: true, names: ['series', 'seriesname', 'seriestitle', 'comicseries', 'title', 'comic', 'comictitle', 'comicname', 'comicbook', 'booktitle', 'bookname', 'name', 'book', 'fulltitle'] },
  { field: 'issue', label: 'Issue number', names: ['issue', 'issuenumber', 'issuenr', 'issueno', 'issuenum', 'number', 'num', 'no', 'nr'] },
  { field: 'variant', label: 'Variant cover', names: ['variantdescription', 'variantname', 'variant', 'covervariant', 'cover', 'edition'] },
  { field: 'publisher', label: 'Publisher', names: ['publisher', 'pub', 'publishername'] },
  { field: 'year', label: 'Year', names: ['year', 'releaseyear', 'coveryear', 'pubyear', 'publicationyear', 'issueyear'] },
  { field: 'date', label: 'Release or cover date', hint: 'Used for the year when there is no year column', names: ['releasedate', 'coverdate', 'publicationdate', 'pubdate', 'storedate', 'onsaledate', 'date'] },
  { field: 'runYear', label: 'Year the series began', hint: 'Tells two runs of one title apart', names: ['seriesyear', 'seriesstartyear', 'seriesyearbegin', 'seriesbegan', 'startyear', 'yearbegan', 'volumeyear', 'seriesvolume', 'volume', 'vol'] },
  { field: 'grade', label: 'Condition or grade', hint: 'A number such as 9.4, or a name such as NM or Very Fine', names: ['grade', 'condition', 'mygrade', 'gradevalue', 'cgcgrade', 'numericgrade'] },
  { field: 'grader', label: 'Graded by', hint: 'A grading company here keeps the exact grade, as on a CGC case', names: ['gradingcompany', 'gradingservice', 'gradedby', 'grader', 'slabcertificationnumber', 'certificationnumber', 'certnumber', 'rawslabbed', 'slabbed', 'slab'] },
  { field: 'paid', label: 'What you paid', names: ['purchaseprice', 'pricepaid', 'paid', 'amountpaid', 'purchasecost', 'cost', 'myprice', 'price'] },
  { field: 'boughtOn', label: 'When you bought it', names: ['purchasedate', 'datepurchased', 'purchased', 'boughton', 'bought', 'dateacquired', 'acquired', 'datebought'] },
  { field: 'coverPrice', label: 'Original cover price', names: ['coverprice', 'originalprice', 'retailprice', 'listprice', 'srp', 'msrp'] },
  { field: 'value', label: 'Your value for it', names: ['myvalue', 'currentvalue', 'estimatedvalue', 'marketvalue', 'value'] },
  { field: 'quantity', label: 'How many copies', names: ['quantity', 'qty', 'copies', 'copiesowned', 'count', 'numberofcopies'] },
  { field: 'signedBy', label: 'Signed by', names: ['signedby', 'signature', 'signatures', 'autographedby', 'autograph', 'signed'] },
  { field: 'note', label: 'Notes', names: ['notes', 'note', 'mynotes', 'comments', 'comment', 'remarks'] },
  { field: 'box', label: 'Storage box', hint: 'The box you keep it in', names: ['storagebox', 'box', 'boxnumber', 'location', 'storage', 'storagelocation'] },
  { field: 'character', label: 'Character or team', hint: 'Left out, Longbox works it out from the title', names: ['character', 'maincharacter', 'characters', 'hero', 'team', 'filedunder', 'group'] },
  { field: 'status', label: 'In collection or wanted', hint: 'Rows marked wanted, on order or sold are left out', names: ['collectionstatus', 'status', 'incollection', 'owned'] },
]

export type ColumnMap = Partial<Record<Field, number>>

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '')

/** A cell as trimmed text. A date becomes its day, "2024-10-09". */
export function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return ''
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? '' : cell.toISOString().slice(0, 10)
  if (typeof cell === 'number') return Number.isFinite(cell) ? String(cell) : ''
  if (typeof cell === 'boolean') return cell ? 'Yes' : 'No'
  return cell.replace(/\s+/g, ' ').trim()
}

/**
 * Which column of the file holds each field, from the headings in its first
 * row. `header` is false when no heading in the first row is one Longbox knows;
 * the columns are then taken in order: series, issue.
 */
export function guessColumns(first: Cell[]): { map: ColumnMap; header: boolean } {
  const heads = first.map((c) => (cellText(c) === '#' ? 'issue' : plain(cellText(c))))
  const map: ColumnMap = {}
  const taken = new Set<number>()
  for (const { field, names } of FIELDS) {
    for (const name of names) {
      const at = heads.findIndex((h, i) => h === name && !taken.has(i))
      if (at >= 0) {
        map[field] = at
        taken.add(at)
        break
      }
    }
  }
  // Any heading Longbox knows makes the first row headings. A file whose headings name
  // no series column still has them; the member then says which column the series is in.
  if (taken.size > 0) return { map, header: true }
  // A bare list. First column the series, second the issue.
  return { map: first.length > 1 ? { title: 0, issue: 1 } : { title: 0 }, header: false }
}

/**
 * Splits delimited text (CSV, tab or semicolon separated, or a pasted list)
 * into rows of cells. Quoted cells may hold the separator, line breaks and
 * doubled quotes. The separator is whichever of tab, comma, semicolon and bar
 * splits the first lines most evenly.
 */
export function parseDelimited(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const sample = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 12)
  const score = (sep: string) => {
    const counts = sample.map((line) => splitLine(line, sep).length)
    const most = Math.min(...counts)
    return most > 1 ? most * 1000 - (Math.max(...counts) - most) : 0
  }
  const sep = ['\t', ',', ';', '|'].map((s) => ({ s, n: sample.length ? score(s) : 0 })).sort((a, b) => b.n - a.n)[0]
  const delimiter = sep.n > 0 ? sep.s : ','

  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      rows.push(row)
      row = []
      if (rows.length > IMPORT_ROWS) break
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''))
}

function splitLine(line: string, sep: string) {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') quoted = !quoted
    else if (ch === sep && !quoted) {
      cells.push(cell)
      cell = ''
    } else cell += ch
  }
  cells.push(cell)
  return cells
}

// ---- reading single values ----

/** A price in cents: "$1,234.50", "3.99", "3,99" or a number. 0 when there is none. */
export function readMoney(cell: Cell): number {
  if (typeof cell === 'number') return cell > 0 && Number.isFinite(cell) ? Math.min(Math.round(cell * 100), 2_000_000_000) : 0
  let text = cellText(cell).replace(/[^0-9.,-]/g, '')
  if (!text || text.startsWith('-')) return 0
  // "3,99": a decimal comma. "1,234.50" and "1,234": commas between thousands.
  if (/^\d+,\d{1,2}$/.test(text)) text = text.replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(text)) text = text.replace(/\./g, '').replace(',', '.')
  else text = text.replace(/,/g, '')
  const n = Number(text)
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 100), 2_000_000_000) : 0
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const day = (y: number, m: number, d: number) => {
  if (!(y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null
  const made = new Date(Date.UTC(y, m - 1, d))
  return made.getUTCMonth() === m - 1 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null
}
const fullYear = (y: number) => (y >= 100 ? y : y + (y <= (new Date().getUTCFullYear() % 100) + 1 ? 2000 : 1900))

/**
 * A date as "2024-10-09", from an Excel date or from text written as
 * 2024-10-09, 10/09/2024 (month first), Oct 09, 2024 or 9 Oct 2024. Null when
 * it is not a date, including the "0000-00-00" some apps export for no date.
 */
export function readDate(cell: Cell): string | null {
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? null : day(cell.getUTCFullYear(), cell.getUTCMonth() + 1, cell.getUTCDate())
  const text = cellText(cell)
  if (!text) return null
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text)
  if (m) return day(Number(m[1]), Number(m[2]), Number(m[3]))
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text)
  if (m) {
    const [a, b, y] = [Number(m[1]), Number(m[2]), fullYear(Number(m[3]))]
    // Month first, as in the US, unless that cannot be a month.
    return a > 12 && b <= 12 ? day(y, b, a) : day(y, a, b)
  }
  m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(text)
  if (m && MONTHS.includes(m[1].toLowerCase())) return day(Number(m[3]), MONTHS.indexOf(m[1].toLowerCase()) + 1, Number(m[2]))
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3})[a-z]*\.?,?[\s-]+(\d{2}|\d{4})$/.exec(text)
  if (m && MONTHS.includes(m[2].toLowerCase())) return day(fullYear(Number(m[3])), MONTHS.indexOf(m[2].toLowerCase()) + 1, Number(m[1]))
  return null
}

/** A year from a year cell ("1988", 1988) or from a date or "Oct 2024". Null outside 1900 to 2100. */
export function readYear(cell: Cell): number | null {
  if (typeof cell === 'number') return Number.isInteger(cell) && cell >= 1900 && cell <= 2100 ? cell : null
  const date = readDate(cell)
  if (date) return Number(date.slice(0, 4))
  const m = /(?:^|[^\d])((?:19|20)\d\d)(?:$|[^\d])/.exec(cellText(cell))
  return m ? Number(m[1]) : null
}

// Grade names, as the scale's own labels and the other ways they are written.
const NAMED: [number, string[]][] = [
  [10, ['GEM MINT', 'GEM', 'GM']],
  [9.9, ['MINT', 'MT', 'M']],
  [9.8, ['NM/M', 'NM/MT', 'NEAR MINT/MINT', 'NMM']],
  [9.6, ['NM+', 'NEAR MINT+', 'NEAR MINT PLUS']],
  [9.4, ['NM', 'NEAR MINT']],
  [9.2, ['NM-', 'NEAR MINT-', 'NEAR MINT MINUS']],
  [9, ['VF/NM', 'VERY FINE/NEAR MINT', 'VFNM']],
  [8.5, ['VF+', 'VERY FINE+', 'VERY FINE PLUS']],
  [8, ['VF', 'VERY FINE']],
  [7.5, ['VF-', 'VERY FINE-', 'VERY FINE MINUS']],
  [7, ['FN/VF', 'F/VF', 'FINE/VERY FINE', 'FVF']],
  [6.5, ['FN+', 'F+', 'FINE+', 'FINE PLUS']],
  [6, ['FN', 'F', 'FINE']],
  [5.5, ['FN-', 'F-', 'FINE-', 'FINE MINUS']],
  [5, ['VG/FN', 'VG/F', 'VERY GOOD/FINE', 'VGF']],
  [4.5, ['VG+', 'VERY GOOD+', 'VERY GOOD PLUS']],
  [4, ['VG', 'VERY GOOD']],
  [3.5, ['VG-', 'VERY GOOD-', 'VERY GOOD MINUS']],
  [3, ['GD/VG', 'G/VG', 'GOOD/VERY GOOD', 'GVG']],
  [2.5, ['GD+', 'G+', 'GOOD+', 'GOOD PLUS']],
  [2, ['GD', 'G', 'GOOD']],
  [1.8, ['GD-', 'G-', 'GOOD-', 'GOOD MINUS']],
  [1.5, ['FR/GD', 'FA/GD', 'FR/G', 'FA/G', 'FAIR/GOOD']],
  [1, ['FR', 'FA', 'FAIR']],
  [0.5, ['PR', 'PO', 'P', 'POOR']],
]
const BY_NAME = new Map(NAMED.flatMap(([grade, names]) => names.map((n) => [n.replace(/\s+/g, ''), grade] as const)))
const SLABBERS = /\b(CGC|CBCS|PGX|EGS|PSA|HALO)\b/i

/**
 * A grade on Longbox's scale from "9.8", "CGC 9.8", "NM", "Very Fine+" or
 * "VF/NM 9.0". `unread` is true when there was something in the cell that is
 * not a grade; a blank cell is simply no grade.
 */
export function readGrade(cell: Cell): { grade: number | null; slab: boolean; unread: boolean } {
  if (typeof cell === 'number') {
    const grade = snapToScale(cell)
    return { grade, slab: false, unread: grade === null && cell !== 0 }
  }
  const text = cellText(cell)
  if (!text || /^(n\/?a|none|ungraded|raw|not graded|-+|\?+|0)$/i.test(text)) return { grade: null, slab: false, unread: false }
  const slab = SLABBERS.test(text)
  const number = /(?:^|[^\d.])(10(?:\.0)?|\d(?:\.\d)?)(?:$|[^\d.])/.exec(text)
  if (number) {
    const grade = snapToScale(Number(number[1]))
    if (grade !== null) return { grade, slab, unread: false }
  }
  const name = text.toUpperCase().replace(SLABBERS, '').replace(/\(.*?\)/g, '').replace(/\s*([/+-])\s*/g, '$1').replace(/\s+/g, ' ').trim().replace(/\s+/g, '')
  const grade = BY_NAME.get(name) ?? null
  return { grade, slab, unread: grade === null }
}

/** True when a "graded by" cell names a grading company or a slab, as opposed to raw. */
export const isSlabbed = (cell: Cell) => {
  const text = cellText(cell)
  return text !== '' && !/^(raw|none|no|n\/?a|ungraded|not graded|unslabbed|false|0|-+)$/i.test(text)
}

const NOT_VARIANT = /^(regular|regular cover|standard|standard cover|main|main cover|cover a|a|n\/?a|none|no|-+|1st print(ing)?|first print(ing)?|newsstand|direct|direct edition)$/i

/** Which variant cover a cell names; blank for the regular cover. A lone letter becomes "Cover B". */
export function readVariant(cell: Cell): string {
  const text = cellText(cell)
  if (!text || NOT_VARIANT.test(text)) return ''
  if (/^[B-Z]$/i.test(text)) return `Cover ${text.toUpperCase()}`
  if (/^(yes|y|true|variant|x)$/i.test(text)) return PLAIN_VARIANT
  return text.slice(0, 60)
}

const NOT_OWNED = /want|wish|order|sold|not in|missing|^(no|n|false|0)$/i

// ---- a row as a book ----

/** One row of the file as a book ready to save. Prices are in cents. */
export type ImportBook = {
  /** The row's line in the file, counting the headings as line 1. */
  row: number
  title: string
  issue: string
  variant: string
  publisher: string
  year: number | null
  runYear: number | null
  grade: number | null
  certified: boolean
  paidCents: number
  coverCents: number
  valueCents: number
  boughtOn: string | null
  signedBy: string
  note: string
  /** The box it is kept in, and the character or team it is filed under; blank when the file does not say. */
  box: string
  character: string
  copies: number
}

export type Skipped = { row: number; why: string; text: string }

export type ImportPlan = {
  books: ImportBook[]
  skipped: Skipped[]
  /** Rows with no issue number, saved as #1. */
  noIssue: number
  /** Rows whose grade could not be read; saved ungraded. */
  gradeUnread: number
  /** Rows asking for more copies than one row may stand for. */
  copiesCut: number
}

/** "Amazing Spider-Man #300 Newsstand" as its title, issue and what follows. */
function splitFullTitle(text: string): { title: string; issue: string; rest: string } | null {
  let m = /^(.*?\S)\s*#\s*([0-9A-Za-z½][0-9A-Za-z.½/-]{0,11})\s*(.*)$/.exec(text)
  if (m) return { title: m[1], issue: m[2], rest: m[3].replace(/^[\s:,(-]+|[\s)]+$/g, '') }
  m = /^(.*[^\d\s])\s+(\d{1,4})$/.exec(text)
  return m ? { title: m[1], issue: m[2], rest: '' } : null
}

/**
 * Turns the file's rows into books. `lettered` is whether issue numbers carry
 * a cover letter ("1A" for the regular cover, "1B" for a variant), as CLZ
 * exports do; when it is left out it is worked out from the rows.
 */
export function planImport(rows: Cell[][], map: ColumnMap, options: { header: boolean; lettered?: boolean }): ImportPlan {
  const body = options.header ? rows.slice(1) : rows
  const first = options.header ? 2 : 1
  const at = (cells: Cell[], field: Field): Cell => (map[field] === undefined ? undefined : cells[map[field] as number])
  const lettered = options.lettered ?? body.some((cells) => /^#?\d{1,5}A$/.test(cellText(at(cells, 'issue'))))
  const plan: ImportPlan = { books: [], skipped: [], noIssue: 0, gradeUnread: 0, copiesCut: 0 }

  body.forEach((cells, i) => {
    const row = first + i
    const shown = cells.map(cellText).filter(Boolean).join(' · ').slice(0, 120)
    if (!cells.some((c) => cellText(c) !== '')) return
    const skip = (why: string) => plan.skipped.push({ row, why, text: shown })

    let title = cellText(at(cells, 'title'))
    let issue = cellText(at(cells, 'issue')).replace(/^#\s*/, '')
    let variant = readVariant(at(cells, 'variant'))
    if (!title) return skip('No series title')

    if (!issue) {
      // One column holding "Amazing Spider-Man #300".
      const parts = splitFullTitle(title)
      if (parts) {
        title = parts.title
        issue = parts.issue
        if (!variant && parts.rest) variant = readVariant(parts.rest)
      }
    }
    if (lettered) {
      const m = /^(\d{1,5})([A-Z])$/.exec(issue)
      if (m) {
        issue = m[1]
        if (!variant && m[2] !== 'A') variant = `Cover ${m[2]}`
      }
    }
    if (/^\d+$/.test(issue)) issue = String(Number(issue))
    else if (/^\d+\.0+$/.test(issue)) issue = String(parseInt(issue, 10))
    if (issue.length > 12) return skip('Issue number is too long')
    if (!issue) {
      issue = '1'
      plan.noIssue++
    }
    title = title.slice(0, 120)

    const status = cellText(at(cells, 'status'))
    if (status && NOT_OWNED.test(status)) return skip(`Marked "${status.slice(0, 30)}", not in your collection`)

    let copies = 1
    const qty = cellText(at(cells, 'quantity'))
    if (qty) {
      const n = Math.trunc(Number(qty.replace(/[^0-9.-]/g, '')))
      if (n === 0) return skip('Quantity is 0')
      if (Number.isFinite(n) && n > 1) {
        copies = Math.min(n, IMPORT_COPIES)
        if (n > IMPORT_COPIES) plan.copiesCut++
      }
    }

    const read = readGrade(at(cells, 'grade'))
    if (read.unread) plan.gradeUnread++
    const year = readYear(at(cells, 'year')) ?? readYear(at(cells, 'date'))
    const began = readYear(at(cells, 'runYear'))
    const note = cellText(at(cells, 'note')).slice(0, 280)
    const signed = cellText(at(cells, 'signedBy'))

    plan.books.push({
      row,
      title,
      issue,
      variant,
      publisher: tidyPublisher(cellText(at(cells, 'publisher'))),
      year,
      runYear: began,
      grade: read.grade,
      certified: read.grade !== null && (read.slab || isSlabbed(at(cells, 'grader'))),
      paidCents: readMoney(at(cells, 'paid')),
      coverCents: Math.min(readMoney(at(cells, 'coverPrice')), 100_000),
      valueCents: readMoney(at(cells, 'value')),
      boughtOn: readDate(at(cells, 'boughtOn')),
      signedBy: /^(no|n|false|0|none|n\/?a|-+)$/i.test(signed) ? '' : signed.slice(0, 120),
      note,
      box: cellText(at(cells, 'box')).slice(0, 40),
      character: cellText(at(cells, 'character')).slice(0, 40),
      copies,
    })
  })
  return plan
}

/**
 * Names the run on books whose file says which year their series began, where
 * the plain title would mix two runs: when the file holds the same title with
 * two different start years, or the member already keeps that title's runs
 * apart ("Iron Man (2024)"). Elsewhere the title is left as it is.
 */
export function settleRuns(books: ImportBook[], ownedTitles: string[]): ImportBook[] {
  const years = new Map<string, Set<number>>()
  for (const b of books) {
    const { base, year } = splitVolume(b.title)
    if (year === null && b.runYear !== null) years.set(titleKey(base), (years.get(titleKey(base)) ?? new Set()).add(b.runYear))
  }
  const named = new Map<string, Set<number>>()
  for (const title of ownedTitles) {
    const { base, year } = splitVolume(title)
    if (year !== null) named.set(titleKey(base), (named.get(titleKey(base)) ?? new Set()).add(year))
  }
  return books.map((b) => {
    const { base, year } = splitVolume(b.title)
    if (year !== null || b.runYear === null) return b
    const key = titleKey(base)
    const apart = (years.get(key)?.size ?? 0) > 1 || named.get(key)?.has(b.runYear)
    return apart ? { ...b, title: withVolume(b.title, b.runYear) } : b
  })
}

/** What marks one book among a member's: its series, issue and variant. */
export const ownKey = (b: { title: string; issue: string; variant?: string | null }) =>
  `${titleKey(b.title)}|${issueKey(b.issue)}|${(b.variant ?? '').trim().toLowerCase()}`

/** How many books the plan saves, counting every copy. */
export const copyCount = (books: ImportBook[]) => books.reduce((sum, b) => sum + b.copies, 0)

/** The series in a plan, most books first. */
export function seriesOf(books: ImportBook[]) {
  const counts = new Map<string, { title: string; books: number }>()
  for (const b of books) {
    const key = titleKey(b.title)
    const seen = counts.get(key) ?? { title: b.title, books: 0 }
    counts.set(key, { ...seen, books: seen.books + b.copies })
  }
  return [...counts.entries()].map(([key, s]) => ({ key, ...s })).sort((a, b) => b.books - a.books || a.title.localeCompare(b.title))
}

/**
 * Checks one book again before it is saved, whatever sent it: lengths, the
 * grade scale, sensible years and prices. Null when it cannot be a book.
 */
export function cleanBook(raw: unknown): ImportBook | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
  const whole = (v: unknown, low: number, high: number) => (typeof v === 'number' && Number.isInteger(v) && v >= low && v <= high ? v : null)
  const cents = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), max) : 0)
  const title = text(r.title, 120)
  const issue = text(r.issue, 12).replace(/^#/, '') || '1'
  if (!title) return null
  const grade = typeof r.grade === 'number' && (SCALE as readonly number[]).includes(r.grade) ? r.grade : null
  const bought = text(r.boughtOn, 10)
  return {
    row: whole(r.row, 1, 10_000_000) ?? 0,
    title,
    issue,
    variant: text(r.variant, 60),
    publisher: tidyPublisher(text(r.publisher, 60)),
    year: whole(r.year, 1900, 2100),
    runYear: whole(r.runYear, 1900, 2100),
    grade,
    certified: grade !== null && r.certified === true,
    paidCents: cents(r.paidCents, 2_000_000_000),
    coverCents: cents(r.coverCents, 100_000),
    valueCents: cents(r.valueCents, 2_000_000_000),
    boughtOn: readDate(bought),
    signedBy: text(r.signedBy, 120),
    note: text(r.note, 280),
    box: text(r.box, 40),
    character: text(r.character, 40),
    copies: whole(r.copies, 1, IMPORT_COPIES) ?? 1,
  }
}
