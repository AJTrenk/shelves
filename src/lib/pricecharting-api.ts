import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { pickProduct, pricesOf, type PcProduct, type PcWanted } from '@/lib/pricecharting-match'
import { splitVolume } from '@/lib/series'

// Talks to PriceCharting's paid API (https://www.pricecharting.com/api-documentation).
//
// Their data is licensed for internal use only, so what comes back is kept in
// `price_refs`, which no member can read, and shown to the admin as a
// reference beside the Longbox price box. It is never copied into a book or
// into the Longbox price. They allow one call a second.

const BASE = (process.env.PRICECHARTING_API_URL ?? 'https://www.pricecharting.com').replace(/\/$/, '')

/** How the token in the site's settings stands: there and well formed, there but malformed, or not there. */
export function priceChartingToken(): { token: string | null; state: 'on' | 'bad' | 'off' } {
  const token = process.env.PRICECHARTING_TOKEN?.trim() ?? ''
  if (!token) return { token: null, state: 'off' }
  return /^[A-Za-z0-9]{40}$/.test(token) ? { token, state: 'on' } : { token: null, state: 'bad' }
}

/** 'denied' when PriceCharting turns the token away; 'busy' when calls come too fast; 'down' for anything else. */
export class PcError extends Error {
  constructor(public reason: 'denied' | 'busy' | 'down') {
    super(`PriceCharting: ${reason}`)
  }
}

const GAP = 1150
let last = 0
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** One call, at least a second after the one before. Null when PriceCharting has nothing for the question. */
async function call(token: string, path: 'product' | 'products', params: Record<string, string>): Promise<Record<string, unknown> | null> {
  const wait = last + GAP - Date.now()
  if (wait > 0) await sleep(wait)
  last = Date.now()
  let response: Response
  try {
    // The token travels in the address, as their API asks. The address is never logged.
    response = await fetch(`${BASE}/api/${path}?${new URLSearchParams({ t: token, ...params })}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    })
  } catch {
    throw new PcError('down')
  } finally {
    last = Date.now()
  }
  let body: Record<string, unknown> | null = null
  try {
    body = (await response.json()) as Record<string, unknown>
  } catch {
    body = null
  }
  if (response.ok && body?.status === 'success') return body
  const message = String(body?.['error-message'] ?? '').slice(0, 200)
  if (response.status === 429) throw new PcError('busy')
  if (response.status === 401 || response.status === 403 || /token|subscri|permission|authori|access/i.test(message)) {
    console.error('PriceCharting turned the request away', response.status, message)
    throw new PcError('denied')
  }
  // "No such product" for a question with no answer.
  if (response.status === 400 || response.status === 404) return null
  console.error('PriceCharting request failed', response.status, message)
  throw new PcError('down')
}

const asProduct = (row: unknown): PcProduct | null => {
  if (!row || typeof row !== 'object') return null
  const r = row as Record<string, unknown>
  const id = String(r.id ?? '').slice(0, 40)
  const name = String(r['product-name'] ?? '').slice(0, 200)
  return id && name ? { id, name, console: String(r['console-name'] ?? '').slice(0, 200) } : null
}

export type RefOutcome = {
  /** Issues asked about in this run. */
  looked: number
  /** Of those, how many PriceCharting had. */
  found: number
  /** Issues still waiting. */
  left: number
  stopped: 'off' | 'denied' | 'busy' | 'down' | null
}

type Todo = PcWanted & { ref_key: string; waiting: number }

/**
 * Looks up a few issues that have no PriceCharting figure yet and keeps what
 * comes back. `db` must be the server's own client: members cannot touch
 * `price_refs`. The admin page calls this again and again until none are left.
 *
 * For each issue: ask for the single best match, which comes with its prices.
 * If that is plainly the issue, done in one call. If not, ask for the list of
 * matches, choose from it, and fetch the chosen one's prices.
 */
export async function lookUpRefs(db: SupabaseClient, { max = 6, budgetMs = 28_000 }: { max?: number; budgetMs?: number } = {}): Promise<RefOutcome> {
  const outcome: RefOutcome = { looked: 0, found: 0, left: 0, stopped: null }
  const { token } = priceChartingToken()
  if (!token) return { ...outcome, stopped: 'off' }
  const { data, error } = await db.rpc('price_ref_todo', { p_limit: max })
  if (error) throw new Error(error.message)
  const todo = (data ?? []) as Todo[]
  outcome.left = todo.length ? Number(todo[0].waiting) : 0

  const started = Date.now()
  // Another run may have finished a moment ago, so the first call waits its second too.
  last = Date.now()
  try {
    for (const asked of todo) {
      if (Date.now() - started > budgetMs) break
      // "Iron Man (2024)" names a run of Iron Man; PriceCharting knows it by the plain name.
      const want = { ...asked, title: splitVolume(asked.title).base }
      const words = `${want.title} #${want.issue.trim().replace(/^#/, '')}${want.year ? ` ${want.year}` : ''}`.replace(/\s+/g, ' ').slice(0, 160)
      const first = await call(token, 'product', { q: words })
      const firstProduct = asProduct(first)
      let pick = firstProduct ? pickProduct(want, [firstProduct]) : null
      let chosen = pick ? first : null
      let nearest = firstProduct
      if (!pick?.sure) {
        const list = await call(token, 'products', { q: words })
        const products = (Array.isArray(list?.products) ? list.products : []).map(asProduct).filter((p): p is PcProduct => p !== null)
        nearest = nearest ?? products[0] ?? null
        // The first answer stays in the running, ahead of the list, so an equal match keeps it.
        const again = pickProduct(want, firstProduct ? [firstProduct, ...products] : products)
        if (again && again.product.id !== firstProduct?.id) {
          chosen = await call(token, 'product', { id: again.product.id })
          pick = chosen ? again : pick
          if (!chosen && pick) chosen = first
        } else if (again) {
          pick = again
        }
      }
      const prices = pick && chosen ? pricesOf(chosen) : {}
      const status = !pick ? 'none' : pick.sure ? 'found' : 'unsure'
      // For an issue with no match, what PriceCharting offered instead is kept, to show why.
      const shown = pick?.product ?? nearest
      const { error: unsaved } = await db.from('price_refs').upsert({
        ref_key: want.ref_key,
        title: asked.title.slice(0, 200),
        issue: want.issue.slice(0, 40),
        year: want.year,
        status,
        product_id: shown?.id ?? null,
        product_name: shown?.name ?? null,
        console_name: shown?.console ?? null,
        prices,
        fetched_at: new Date().toISOString(),
      })
      if (unsaved) throw new Error(unsaved.message)
      outcome.looked++
      outcome.left = Math.max(0, outcome.left - 1)
      if (pick) outcome.found++
    }
  } catch (problem) {
    if (!(problem instanceof PcError)) throw problem
    outcome.stopped = problem.reason
  }
  return outcome
}
