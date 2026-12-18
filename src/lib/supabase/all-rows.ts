// Supabase answers a request with at most 1,000 rows unless the project's
// setting is raised, whatever limit the request asks for. A member with a large
// collection would silently lose the rest, so whole-collection reads go
// through here and are fetched a page at a time.

const PAGE = 1000

type Answer = { data: unknown; error: { message: string } | null }

/**
 * Every row of a query. `page` builds the request for rows `from` to `to`; it
 * must put the rows in a fixed order (end with a unique column such as `id`),
 * or pages can overlap. Stops at `max` rows.
 */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Answer>, max = 20_000): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const rows: T[] = []
  for (let from = 0; from < max; from += PAGE) {
    const { data, error } = await page(from, Math.min(from + PAGE, max) - 1)
    if (error) return { data: null, error }
    const got = (data ?? []) as T[]
    rows.push(...got)
    if (got.length < PAGE) break
  }
  return { data: rows, error: null }
}
