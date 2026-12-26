// Runs the migrations against an in-memory Postgres with stand-ins for the
// parts Supabase provides (auth, storage, roles), then checks the rules that
// matter: who can see what, and that AI grades cannot be forged.
//   npm run test:db
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const db = new PGlite()

await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb, email text, email_confirmed_at timestamptz, last_sign_in_at timestamptz);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid, bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable
    as $$ select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`)

const dir = new URL('../supabase/migrations/', import.meta.url)
for (const file of readdirSync(dir).sort()) {
  await db.exec(readFileSync(new URL(file, dir), 'utf8'))
}

const A = 'aaaaaaaa-0000-4000-8000-000000000001'
const B = 'bbbbbbbb-0000-4000-8000-000000000002'
const C = 'cccccccc-0000-4000-8000-000000000003'

async function as(role, uid, sql, params) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`)
  try {
    return await db.query(sql, params)
  } finally {
    await db.exec('reset role')
  }
}
const fails = (p, re) => assert.rejects(p, re)

// Sign-up creates a profile; a taken or invalid handle falls back to a generated one.
await db.query(`insert into auth.users values ($1, '{"handle":"LongboxLarry"}'), ($2, '{"handle":"longboxlarry"}'), ($3, '{}')`, [A, B, C])
const handles = (await db.query('select id, handle from public.profiles order by id')).rows
assert.equal(handles[0].handle, 'longboxlarry')
assert.match(handles[1].handle, /^collector_[0-9a-f]{10}$/)
assert.match(handles[2].handle, /^collector_[0-9a-f]{10}$/)
assert.equal((await as('anon', null, `select public.handle_available('LONGBOXLARRY') ok`)).rows[0].ok, false)
assert.equal((await as('anon', null, `select public.handle_available('free_name') ok`)).rows[0].ok, true)

// Allowance: the server claims grades; the limit holds; members cannot claim or write.
const claim = (uid, limit) => as('service_role', null, 'select public.claim_ai_grade($1, $2) id', [uid, limit])
const g1 = (await claim(A, 2)).rows[0].id
const g2 = (await claim(A, 2)).rows[0].id
assert.ok(g1 && g2)
assert.equal((await claim(A, 2)).rows[0].id, null)
await fails(as('authenticated', A, 'select public.claim_ai_grade($1, 99)', [A]), /permission denied/)
await fails(as('authenticated', A, `insert into public.ai_grades (user_id, grade) values ($1, 9.8)`, [A]), /permission denied/)
await fails(as('authenticated', A, `update public.ai_grades set grade = 9.8`), /permission denied/)
await as('service_role', null, `update public.ai_grades set grade = 8.5, grade_low = 8.0, grade_high = 9.0,
  defects = '[{"area":"spine","note":"stress ticks","severity":"minor"}]' where id = $1`, [g1])
assert.equal((await as('authenticated', A, 'select count(*)::int n from public.ai_grades')).rows[0].n, 2)
assert.equal((await as('authenticated', B, 'select count(*)::int n from public.ai_grades')).rows[0].n, 0)

// Books: an AI-labelled book takes its numbers from the estimate, whatever the browser sends.
const add = (uid, cols, vals) =>
  as('authenticated', uid, `insert into public.books (title, issue, ${cols}) values ('Test Book', '1', ${vals}) returning *`)
const ai = (await add(A, 'grade, grade_source, ai_grade_id, paid_cents, value_cents', `9.8, 'ai', '${g1}', 18000, 42000`)).rows[0]
assert.equal(Number(ai.grade), 8.5)
assert.equal(Number(ai.grade_high), 9)
assert.equal(ai.defects.length, 1)
await fails(add(A, 'grade, grade_source', `9.8, 'ai'`), /has to come from/) // no estimate
await fails(add(A, 'grade, grade_source, ai_grade_id', `9.8, 'ai', '${g2}'`), /does not belong/) // estimate has no grade
await fails(add(B, 'grade, grade_source, ai_grade_id', `9.8, 'ai', '${g1}'`), /does not belong/) // someone else's
await fails(add(A, 'grade, grade_source', `9.7, 'owner'`), /check constraint/) // not on the scale
await fails(add(A, 'grade, grade_source, owner_id', `9.0, 'owner', '${B}'`), /row-level security/)
await fails(add(A, 'grade, grade_source, for_sale', `9.0, 'owner', true`), /check constraint/) // for sale needs a price

// Owner override keeps the defects list but drops the AI range.
const own = (await as('authenticated', A, `update public.books set grade = 9.0, grade_source = 'owner' where id = $1 returning *`, [ai.id])).rows[0]
assert.equal(Number(own.grade), 9)
assert.equal(own.grade_low, null)
assert.equal(own.defects.length, 1)

// Going back to the AI estimate restores its numbers.
const back = (await as('authenticated', A, `update public.books set grade_source = 'ai' where id = $1 returning *`, [ai.id])).rows[0]
assert.equal(Number(back.grade), 8.5)
assert.equal(Number(back.grade_low), 8)

// Privacy: another member sees nothing until the book is listed, and then only the public columns.
assert.equal((await as('authenticated', B, 'select count(*)::int n from public.books')).rows[0].n, 0)
assert.equal((await as('authenticated', B, 'select count(*)::int n from public.listings')).rows[0].n, 0)
await as('authenticated', A, `update public.books set for_sale = true, ask_cents = 40000 where id = $1`, [ai.id])
const listed = (await as('authenticated', B, 'select * from public.listings')).rows
assert.equal(listed.length, 1)
assert.equal(listed[0].seller, 'longboxlarry')
assert.equal(listed[0].ask_cents, 40000)
assert.ok(!('paid_cents' in listed[0]) && !('value_cents' in listed[0]))
assert.equal((await as('authenticated', B, 'select count(*)::int n from public.books')).rows[0].n, 0)
assert.equal((await as('authenticated', B, `update public.books set title = 'x' returning id`)).rows.length, 0)
assert.equal((await as('authenticated', B, `delete from public.books returning id`)).rows.length, 0)
// Since the Marketplace went public, a visitor may read listings (and only listings: see the end of this file).
assert.ok((await as('anon', null, 'select id from public.listings')).rows.length >= 0)
assert.equal((await as('anon', null, 'select count(*)::int n from public.books')).rows[0].n, 0)

// Taking a book off sale clears the price.
const off = (await as('authenticated', A, `update public.books set for_sale = false where id = $1 returning ask_cents`, [ai.id])).rows[0]
assert.equal(off.ask_cents, null)

// Photos: a member can write only inside their own folder.
const put = (uid, name) => as('authenticated', uid, `insert into storage.objects (bucket_id, name) values ('book-photos', $1)`, [name])
await db.exec('grant all on storage.objects to authenticated')
await put(A, `${A}/front.jpg`)
await fails(put(A, `${B}/front.jpg`), /row-level security/)

// A book can be saved without a grade, but not with half of one.
const later = (await add(A, 'value_cents', '0')).rows[0]
assert.equal(later.grade, null); assert.equal(later.grade_source, null); assert.deepEqual(later.defects, [])
await fails(add(A, 'grade', '9.0'), /check constraint/)
await fails(add(A, 'grade_source', `'owner'`), /check constraint/)
const gradedLater = (await as('authenticated', A, `update public.books set grade = 8.0, grade_source = 'owner' where id = $1 returning grade`, [later.id])).rows[0]
assert.equal(Number(gradedLater.grade), 8)

// Runs and wishlist: private to each member, with sane limits.
await as('authenticated', A, `insert into public.series_runs (title_key, title, first_issue, last_issue) values ('daredevil', 'Daredevil', 158, 172)`)
await fails(as('authenticated', A, `insert into public.series_runs (title_key, title, first_issue, last_issue) values ('x', 'X', 10, 5)`), /check constraint/)
await fails(as('authenticated', A, `insert into public.series_runs (title_key, title, first_issue, last_issue) values ('y', 'Y', 1, 5000)`), /check constraint/)
await fails(as('authenticated', A, `insert into public.series_runs (owner_id, title_key, title, first_issue, last_issue) values ($1, 'z', 'Z', 1, 5)`, [B]), /row-level security/)
await as('authenticated', A, `insert into public.wishlist (title_key, title, issue) values ('daredevil', 'Daredevil', '168')`)
await fails(as('authenticated', A, `insert into public.wishlist (title_key, title, issue) values ('daredevil', 'Daredevil', '168')`), /duplicate key/)
await as('authenticated', B, `insert into public.wishlist (title_key, title, issue) values ('daredevil', 'Daredevil', '168')`)
for (const table of ['series_runs', 'wishlist']) {
  assert.equal((await as('authenticated', A, `select count(*)::int n from public.${table}`)).rows[0].n, 1)
  assert.equal((await as('authenticated', C, `select count(*)::int n from public.${table}`)).rows[0].n, 0)
  assert.equal((await as('authenticated', C, `delete from public.${table} returning 1`)).rows.length, 0)
  await fails(as('anon', null, `select * from public.${table}`), /permission denied/)
}

// Catalog: every member can read it, only the server can write to it.
await as('service_role', null, `insert into public.catalog_series (id, name, name_key, issues, issue_count) values (1001, 'Daredevil', 'daredevil', '["1","2","3"]', 3)`)
await as('service_role', null, `insert into public.catalog_publishers (id, name) values (78, 'Marvel')`)
await as('service_role', null, `insert into public.catalog_searches (query_key, series_ids, total) values ('daredevil|', '{1001}', 1)`)
assert.equal((await as('authenticated', B, 'select count(*)::int n from public.catalog_series')).rows[0].n, 1)
assert.equal((await as('authenticated', B, 'select count(*)::int n from public.catalog_publishers')).rows[0].n, 1)
await fails(as('authenticated', B, `insert into public.catalog_series (id, name, name_key) values (9, 'Fake', 'fake')`), /permission denied/)
await fails(as('authenticated', B, `update public.catalog_series set name = 'Fake'`), /permission denied/)
await fails(as('authenticated', B, `delete from public.catalog_series`), /permission denied/)
await fails(as('authenticated', B, `insert into public.catalog_publishers (id, name) values (9, 'Fake')`), /permission denied/)
await fails(as('authenticated', B, 'select * from public.catalog_searches'), /permission denied/)
await fails(as('anon', null, 'select * from public.catalog_series'), /permission denied/)

// A run can be a catalog match, a first and last issue, or both, but never nothing or half a range.
await as('authenticated', B, `insert into public.series_runs (title_key, title, catalog_series_id) values ('daredevil', 'Daredevil', 1001)`)
await as('authenticated', B, `update public.series_runs set first_issue = 1, last_issue = 2 where title_key = 'daredevil'`)
await fails(as('authenticated', B, `insert into public.series_runs (title_key, title) values ('nothing', 'Nothing')`), /check constraint/)
await fails(as('authenticated', B, `insert into public.series_runs (title_key, title, catalog_series_id, first_issue) values ('half', 'Half', 1001, 1)`), /check constraint/)
await fails(as('authenticated', B, `insert into public.series_runs (title_key, title, catalog_series_id) values ('ghost', 'Ghost', 4242)`), /foreign key/)
await fails(as('authenticated', B, `update public.series_runs set catalog_series_id = null, first_issue = null, last_issue = null where title_key = 'daredevil'`), /check constraint/)

// Price data. Members never read price points; they get combined figures once three members have a price.
const D = 'dddddddd-0000-4000-8000-000000000004'
const E = 'eeeeeeee-0000-4000-8000-000000000005'
await db.query(`insert into auth.users values ($1, '{"handle":"dee"}'), ($2, '{"handle":"eve"}')`, [D, E])
const points = async (where = 'true') => (await db.query(`select * from public.price_points where ${where} order by kind, cents`)).rows
const before = (await points()).length
const hulk = (uid, paid, extra = '', vals = '') =>
  as('authenticated', uid, `insert into public.books (title, issue, title_key, issue_key, paid_cents${extra}) values ('Hulk', '181', 'hulk', '181', ${paid}${vals}) returning *`)
const summary = async (uid) => (await as('authenticated', uid, `select * from public.price_summary('hulk', '181')`)).rows
const hA = (await hulk(A, 30000, ', bought_on, grade, grade_source', `, '2020-05-01', 6.0, 'owner'`)).rows[0]
const hB = (await hulk(B, 50000)).rows[0]
assert.equal((await points()).length, before + 2)
assert.deepEqual(await summary(A), []) // two members: nothing shown
await fails(as('authenticated', A, 'select * from public.price_points'), /permission denied/)
await fails(as('authenticated', A, `insert into public.price_points (member_id, book_id, kind, title_key, issue_key, cents) values ($1, $2, 'paid', 'hulk', '181', 1)`, [A, hA.id]), /permission denied/)
await fails(as('anon', null, `select * from public.price_summary('hulk', '181')`), /permission denied/)
await fails(as('authenticated', A, `select public.price_points_fill(null)`), /permission denied/)

// One member with several copies still counts once.
await hulk(A, 90000)
assert.deepEqual(await summary(A), [])
await as('authenticated', A, `delete from public.books where title_key = 'hulk' and paid_cents = 90000`)
assert.equal((await points(`title_key = 'hulk'`)).length, 2) // a removed book takes its prices with it

const hC = (await hulk(C, 40000)).rows[0]
let paid = (await summary(D))[0]
assert.equal(paid.kind, 'paid'); assert.equal(paid.members, 3); assert.equal(paid.mid_cents, 40000)
assert.equal(paid.low_cents, null); assert.equal(paid.high_cents, null) // lowest and highest wait for five members
assert.equal(Number(paid.low_grade), 6); assert.equal(Number(paid.high_grade), 6)
assert.equal((await points(`book_id = '${hA.id}'`))[0].happened_on.toISOString().slice(0, 10), '2020-05-01')

// Editing the book edits its price point; a book with no purchase price has none.
await as('authenticated', C, `update public.books set paid_cents = 44000 where id = $1`, [hC.id])
assert.equal((await summary(A))[0].mid_cents, 44000)
await as('authenticated', C, `update public.books set paid_cents = 0 where id = $1`, [hC.id])
assert.deepEqual(await summary(A), [])
await as('authenticated', C, `update public.books set paid_cents = 40000 where id = $1`, [hC.id])

// Opting out removes what a member paid; opting back in restores it. Only their own switch moves.
await as('authenticated', B, `select public.set_price_sharing(false)`)
assert.deepEqual(await summary(A), [])
await as('authenticated', B, `update public.books set paid_cents = 51000 where id = $1`, [hB.id]) // stays out while off
assert.equal((await points(`member_id = '${B}'`)).length, 0)
assert.equal((await db.query(`select count(*)::int n from public.profiles where share_prices`)).rows[0].n, 4)
await as('authenticated', B, `select public.set_price_sharing(true)`)
assert.equal((await summary(A))[0].members, 3)
await fails(as('anon', null, `select public.set_price_sharing(false)`), /permission denied/)
await fails(as('authenticated', A, 'select share_prices from public.profiles'), /permission denied/) // who shares is private
assert.equal((await as('authenticated', A, 'select count(*)::int n from (select id, handle from public.profiles) p')).rows[0].n, 5)
assert.equal((await as('authenticated', B, 'select public.price_sharing() on_')).rows[0].on_, true)
// Changing the switch on the profile row directly has the same effect.
await as('authenticated', B, `update public.profiles set share_prices = false where id = $1`, [B])
assert.equal((await points(`member_id = '${B}'`)).length, 0)
assert.equal((await as('authenticated', A, `update public.profiles set share_prices = false where id = $1 returning id`, [B])).rows.length, 0)
await as('authenticated', B, `select public.set_price_sharing(true)`)
assert.equal((await points(`member_id = '${B}'`)).length, 1)

// Five members: the range appears.
await hulk(D, 20000); await hulk(E, 60000)
paid = (await summary(A))[0]
assert.equal(paid.members, 5); assert.equal(paid.low_cents, 20000); assert.equal(paid.mid_cents, 40000); assert.equal(paid.high_cents, 60000)

// Asking prices: logged when a book is listed, kept when the member opts out, dated when the price moves.
for (const [uid, id, ask] of [[A, hA.id, 70000], [B, hB.id, 80000], [C, hC.id, 90000]]) {
  await as('authenticated', uid, `update public.books set for_sale = true, ask_cents = $2 where id = $1`, [id, ask])
}
await db.query(`update public.price_points set happened_on = '2026-01-01' where kind = 'asking'`)
await as('authenticated', A, `update public.books set note = 'signed' where id = $1`, [hA.id])
assert.equal((await points(`book_id = '${hA.id}' and kind = 'asking'`))[0].happened_on.toISOString().slice(0, 10), '2026-01-01')
await as('authenticated', A, `update public.books set ask_cents = 75000 where id = $1`, [hA.id])
assert.notEqual((await points(`book_id = '${hA.id}' and kind = 'asking'`))[0].happened_on.toISOString().slice(0, 10), '2026-01-01')
await as('authenticated', C, `select public.set_price_sharing(false)`)
const kinds = Object.fromEntries((await summary(E)).map((r) => [r.kind, r]))
assert.equal(kinds.asking.members, 3); assert.equal(kinds.asking.mid_cents, 80000)
assert.equal(kinds.paid.members, 4)
await as('authenticated', C, `select public.set_price_sharing(true)`)

// Selling: only the owner can, the book leaves, and its paid, asking and sold prices stay.
await fails(as('authenticated', B, `select * from public.record_sale($1, 65000, null)`, [hA.id]), /not in your collection/)
await fails(as('authenticated', A, `select * from public.record_sale($1, 0, null)`, [hA.id]), /needs a price/)
await fails(as('anon', null, `select * from public.record_sale($1, 65000, null)`, [hA.id]), /permission denied/)
await as('authenticated', A, `update public.books set photo_front = $2 where id = $1`, [hA.id, `${A}/hulk.jpg`])
const sale = (await as('authenticated', A, `select * from public.record_sale($1, 65000, '2026-11-20')`, [hA.id])).rows[0]
assert.equal(sale.photo_front, `${A}/hulk.jpg`)
assert.equal((await db.query(`select count(*)::int n from public.books where id = $1`, [hA.id])).rows[0].n, 0)
assert.deepEqual((await points(`book_id = '${hA.id}'`)).map((r) => [r.kind, r.cents]), [['paid', 30000], ['asking', 75000], ['sold', 65000]])
assert.equal((await summary(E)).some((r) => r.kind === 'sold'), false) // one sale: not shown

// A member who opted out can sell without leaving a price behind.
await as('authenticated', B, `select public.set_price_sharing(false)`)
await as('authenticated', B, `select * from public.record_sale($1, 99000, null)`, [hB.id])
assert.deepEqual((await points(`book_id = '${hB.id}'`)).map((r) => r.kind), ['asking'])

// Closing an account takes the member's prices with it.
assert.ok((await points(`member_id = '${A}'`)).length > 0)
await db.query(`delete from auth.users where id = $1`, [A])
assert.equal((await points(`member_id = '${A}'`)).length, 0)

// Automatic catalog matches are marked, and a member's removed matches are theirs alone.
// (Member A's account was closed above, so B, C and D do the talking.)
const runB = (await as('authenticated', B, `select auto_matched from public.series_runs where title_key = 'daredevil'`)).rows[0]
assert.equal(runB.auto_matched, false)
await as('authenticated', B, `update public.series_runs set auto_matched = true where title_key = 'daredevil'`)
await as('authenticated', B, `insert into public.series_match_declines (title_key) values ('daredevil')`)
await fails(as('authenticated', B, `insert into public.series_match_declines (title_key) values ('daredevil')`), /duplicate key/)
await fails(as('authenticated', B, `insert into public.series_match_declines (owner_id, title_key) values ($1, 'x')`, [C]), /row-level security/)
assert.equal((await as('authenticated', B, 'select count(*)::int n from public.series_match_declines')).rows[0].n, 1)
assert.equal((await as('authenticated', C, 'select count(*)::int n from public.series_match_declines')).rows[0].n, 0)
assert.equal((await as('authenticated', C, 'delete from public.series_match_declines returning 1')).rows.length, 0)
await fails(as('anon', null, 'select * from public.series_match_declines'), /permission denied/)
assert.equal((await as('authenticated', B, `delete from public.series_match_declines where title_key = 'daredevil' returning 1`)).rows.length, 1)

// Variant covers: marked on the book, shown on listings, and kept out of the combined price figures.
// (Member B switched price sharing off above, so C owns the variant.)
const v1 = (await as('authenticated', C, `insert into public.books (title, issue, title_key, issue_key, paid_cents, variant) values ('Spawn', '1', 'spawn', '1', 900000, 'Black and white') returning id`)).rows[0]
for (const uid of [C, D, E]) await as('authenticated', uid, `insert into public.books (title, issue, title_key, issue_key, paid_cents) values ('Spawn', '1', 'spawn', '1', 1000)`)
assert.equal((await points(`title_key = 'spawn' and variant`)).length, 1)
const spawn = (await as('authenticated', D, `select * from public.price_summary('spawn', '1')`)).rows
assert.equal(spawn.length, 1); assert.equal(spawn[0].members, 3); assert.equal(spawn[0].mid_cents, 1000)   // the $9,000 variant is not in it
await as('authenticated', C, `update public.books set variant = null where id = $1`, [v1.id])
assert.equal((await points(`title_key = 'spawn' and variant`)).length, 0)
await as('authenticated', C, `update public.books set variant = 'Black and white', for_trade = true where id = $1`, [v1.id])
assert.equal((await as('authenticated', D, `select variant from public.listings where id = $1`, [v1.id])).rows[0].variant, 'Black and white')
await fails(as('authenticated', C, `update public.books set variant = '' where id = $1`, [v1.id]), /check constraint/)
await as('authenticated', C, `select * from public.record_sale($1, 800000, null)`, [v1.id])
assert.equal((await points(`book_id = '${v1.id}' and kind = 'sold'`))[0].variant, true)

// Cover reads: only the server records them, and the monthly limit holds.
const readClaim = (uid, limit) => as('service_role', null, 'select public.claim_cover_read($1, $2) id', [uid, limit])
assert.ok((await readClaim(C, 2)).rows[0].id); assert.ok((await readClaim(C, 2)).rows[0].id)
assert.equal((await readClaim(C, 2)).rows[0].id, null)   // limit reached
assert.ok((await readClaim(D, 2)).rows[0].id)            // another member is unaffected
await db.query(`update public.cover_reads set created_at = now() - interval '40 days' where user_id = $1`, [C])
assert.ok((await readClaim(C, 2)).rows[0].id)            // a new month starts fresh
await fails(as('authenticated', C, 'select public.claim_cover_read($1, 99)', [C]), /permission denied/)
await fails(as('authenticated', C, 'select * from public.cover_reads'), /permission denied/)
await fails(as('authenticated', C, 'delete from public.cover_reads'), /permission denied/)
await as('service_role', null, `update public.cover_reads set model = 'claude-haiku-5-5', input_tokens = 2300, output_tokens = 90 where user_id = $1`, [D])
await as('service_role', null, `update public.ai_grades set input_tokens = 6500, output_tokens = 700`)

// Accounts: name and phone are private to the member; a new login gets them from sign-up.
const F = 'ffffffff-0000-4000-8000-000000000006'
const G = '99999999-0000-4000-8000-000000000007'
await db.query(`insert into auth.users values ($1, '{"handle":"fay","full_name":"  Fay Wray ","phone":"+12015550123"}'), ($2, '{"handle":"gus","full_name":"","phone":"201-555-0123"}')`, [F, G])
assert.deepEqual((await as('authenticated', F, 'select full_name, phone from public.member_details')).rows, [{ full_name: 'Fay Wray', phone: '+12015550123' }])
assert.deepEqual((await as('authenticated', G, 'select full_name, phone from public.member_details')).rows, [{ full_name: null, phone: null }])   // not in shape: left blank
await as('authenticated', G, `update public.member_details set full_name = 'Gus G', phone = '+442071234567'`)
assert.equal((await as('authenticated', G, 'select count(*)::int n from public.member_details')).rows[0].n, 1)   // only their own row
assert.equal((await as('authenticated', F, `update public.member_details set full_name = 'x' where id = $1 returning id`, [G])).rows.length, 0)
await fails(as('authenticated', G, `update public.member_details set phone = '2015550123'`), /check constraint/)
await fails(as('authenticated', G, 'delete from public.member_details'), /permission denied/)
await fails(as('anon', null, 'select * from public.member_details'), /permission denied/)
assert.equal((await as('authenticated', C, 'select count(*)::int n from public.member_details')).rows[0].n, 1)   // members from before the change have a blank row

// Plans: a member sees their own, and cannot change it.
assert.deepEqual((await as('authenticated', F, 'select plan from public.memberships')).rows, [])   // no row means free
await fails(as('authenticated', F, `insert into public.memberships (member_id, plan) values ($1, 'business')`, [F]), /permission denied/)
await as('service_role', null, `insert into public.memberships (member_id, plan) values ($1, 'pro')`, [F])
assert.deepEqual((await as('authenticated', F, 'select plan from public.memberships')).rows, [{ plan: 'pro' }])
assert.deepEqual((await as('authenticated', G, 'select plan from public.memberships')).rows, [])
await fails(as('authenticated', F, `update public.memberships set plan = 'business'`), /permission denied/)
await fails(as('authenticated', F, 'delete from public.memberships'), /permission denied/)

// Usage this month, for the Account page.
await readClaim(F, 99); await readClaim(F, 99); await claim(F, 99)
assert.deepEqual((await as('authenticated', F, 'select * from public.my_usage()')).rows, [{ grades_used: 1, reads_used: 2 }])
assert.deepEqual((await as('authenticated', G, 'select * from public.my_usage()')).rows, [{ grades_used: 0, reads_used: 0 }])
await fails(as('anon', null, 'select * from public.my_usage()'), /permission denied/)

// Signed books and remarks.
const sg = (await as('authenticated', C, `insert into public.books (title, issue, title_key, issue_key, paid_cents, signature, signed_by, remarked, remark_by, for_trade)
  values ('Spawn', '2', 'spawn', '2', 50000, 'certified', 'Todd McFarlane', true, 'Todd McFarlane', true) returning id`)).rows[0]
assert.equal((await points(`book_id = '${sg.id}' and kind = 'paid'`))[0].variant, true)   // kept out of the combined figures
assert.deepEqual((await as('authenticated', D, `select signature, signed_by, remarked, remark_by from public.listings where id = $1`, [sg.id])).rows[0],
  { signature: 'certified', signed_by: 'Todd McFarlane', remarked: true, remark_by: 'Todd McFarlane' })
await as('authenticated', C, `update public.books set signature = null, signed_by = null, remarked = false, remark_by = null where id = $1`, [sg.id])
assert.equal((await points(`book_id = '${sg.id}' and kind = 'paid'`))[0].variant, false)
await as('authenticated', C, `update public.books set remarked = true where id = $1`, [sg.id])
assert.equal((await points(`book_id = '${sg.id}' and kind = 'paid'`))[0].variant, true)
await as('authenticated', C, `update public.books set remarked = false, signature = 'uncertified' where id = $1`, [sg.id])   // signed, signer not known
assert.equal((await points(`book_id = '${sg.id}' and kind = 'paid'`))[0].variant, true)
await fails(as('authenticated', C, `update public.books set signature = null, signed_by = 'Somebody' where id = $1`, [sg.id]), /check constraint/)
await fails(as('authenticated', C, `update public.books set remark_by = 'Somebody' where id = $1`, [sg.id]), /check constraint/)
await fails(as('authenticated', C, `update public.books set signature = 'witnessed' where id = $1`, [sg.id]), /invalid input value/)
await as('authenticated', C, `update public.books set signed_by = 'Greg Capullo' where id = $1`, [sg.id])

// Connections: asked for, accepted by the other member, and only then do they see each other's books.
const cb = (uid, where = '') => as('authenticated', uid, `select * from public.connection_books ${where}`)
const mine = async (uid) => (await db.query('select count(*)::int n from public.books where owner_id = $1', [uid])).rows[0].n
await as('authenticated', F, `insert into public.books (title, issue, title_key, issue_key, paid_cents, value_cents, note) values ('Nova', '1', 'nova', '1', 1500, 9000, 'private note')`)
await as('authenticated', C, `insert into public.books (title, issue, title_key, issue_key, paid_cents, for_sale, ask_cents) values ('Nova', '2', 'nova', '2', 700, true, 2500), ('Nova', '3', 'nova', '3', 700, false, null)`)
assert.ok((await mine(C)) > 0 && (await mine(F)) > 0)
assert.equal((await cb(F)).rows.length, 0)
await fails(as('anon', null, 'select * from public.connection_books'), /permission denied/)
await fails(as('anon', null, 'select * from public.connections'), /permission denied/)
await fails(as('authenticated', F, 'insert into public.connections (requester_id, addressee_id) values ($1, $2)', [C, F]), /row-level security/)   // not in someone else's name
await fails(as('authenticated', F, 'insert into public.connections (requester_id, addressee_id) values ($1, $1)', [F]), /check constraint/)
await fails(as('authenticated', F, 'insert into public.connections (requester_id, addressee_id, accepted_at) values ($1, $2, now())', [F, C]), /permission denied/)   // cannot accept on the other's behalf
await as('authenticated', F, 'insert into public.connections (requester_id, addressee_id) values ($1, $2)', [F, C])
await fails(as('authenticated', C, 'insert into public.connections (requester_id, addressee_id) values ($1, $2)', [C, F]), /duplicate key/)   // one per pair
assert.equal((await cb(F)).rows.length, 0); assert.equal((await cb(C)).rows.length, 0)   // asking shows nothing
assert.equal((await as('authenticated', F, 'select public.is_connected($1) ok', [C])).rows[0].ok, false)
assert.equal((await as('authenticated', B, 'select * from public.connections')).rows.length, 0)   // not a party: sees nothing
assert.equal((await as('authenticated', F, 'update public.connections set accepted_at = now() returning 1')).rows.length, 0)   // the asker cannot accept
await fails(as('authenticated', C, 'update public.connections set requester_id = $1', [B]), /permission denied/)
assert.equal((await as('authenticated', C, 'update public.connections set accepted_at = now() where requester_id = $1 returning 1', [F])).rows.length, 1)
const aSees = (await cb(F)).rows, cSees = (await cb(C)).rows
assert.equal(aSees.length, await mine(C)); assert.ok(aSees.every((b) => b.owner_id === C && b.owner))
assert.equal(cSees.length, await mine(F)); assert.ok(cSees.every((b) => b.owner_id === F))
for (const col of ['paid_cents', 'value_cents', 'bought_on', 'note', 'ai_grade_id']) assert.ok(!(col in aSees[0]), col + ' is shown to connections')
assert.equal((await cb(B)).rows.length, 0); assert.equal((await cb(D)).rows.length, 0)   // nobody else
await fails(as('authenticated', F, 'select paid_cents from public.books where owner_id = $1', [C]).then((r) => { if (r.rows.length === 0) throw new Error('row-level: no rows') }), /no rows/)   // the books table itself stays closed
// an asking price shows only while the book is for sale
const priced = (await db.query('select id, for_sale, ask_cents from public.books where owner_id = $1', [C])).rows
for (const b of priced) assert.equal(aSees.find((x) => x.id === b.id).ask_cents, b.for_sale ? b.ask_cents : null)
// either side can end it, and the books go out of sight again
assert.equal((await as('authenticated', F, 'delete from public.connections where addressee_id = $1 returning 1', [C])).rows.length, 1)
assert.equal((await cb(F)).rows.length, 0); assert.equal((await cb(C)).rows.length, 0)
// a request can be turned down by the member asked, and not removed by anyone else
await as('authenticated', D, 'insert into public.connections (requester_id, addressee_id) values ($1, $2)', [D, C])
assert.equal((await as('authenticated', B, 'delete from public.connections returning 1')).rows.length, 0)
assert.equal((await as('authenticated', C, 'delete from public.connections where requester_id = $1 returning 1', [D])).rows.length, 1)

// Series a member is not collecting: their own list only.
await as('authenticated', C, `insert into public.series_skips (title_key) values ('nova')`)
await fails(as('authenticated', C, `insert into public.series_skips (title_key) values ('nova')`), /duplicate key/)
await fails(as('authenticated', C, `insert into public.series_skips (owner_id, title_key) values ($1, 'nova')`, [D]), /row-level security/)
await fails(as('authenticated', C, `insert into public.series_skips (title_key) values ('')`), /check constraint/)
await fails(as('anon', null, 'select * from public.series_skips'), /permission denied/)
assert.deepEqual((await as('authenticated', C, 'select title_key from public.series_skips')).rows, [{ title_key: 'nova' }])
assert.equal((await as('authenticated', D, 'select * from public.series_skips')).rows.length, 0)
assert.equal((await as('authenticated', D, 'delete from public.series_skips returning 1')).rows.length, 0)
assert.equal((await as('authenticated', C, `delete from public.series_skips where title_key = 'nova' returning 1`)).rows.length, 1)

// Following a listing: a member's own list only, one follow per listing, and it outlives the book.
const followed = (await db.query('select id from public.books limit 1')).rows[0].id
await as('authenticated', C, `insert into public.listing_follows (book_id, title, issue, ask_cents, for_trade) values ($1, 'Nova', '1', 2500, false)`, [followed])
await fails(as('authenticated', C, `insert into public.listing_follows (book_id, title, issue) values ($1, 'Nova', '1')`, [followed]), /duplicate key/)
await fails(as('authenticated', C, `insert into public.listing_follows (follower_id, book_id, title, issue) values ($1, $2, 'Nova', '1')`, [D, followed]), /row-level security/)
await fails(as('authenticated', C, `insert into public.listing_follows (book_id, title, issue) values ($1, '', '1')`, [followed]), /check constraint/)
await fails(as('authenticated', C, `insert into public.listing_follows (book_id, title, issue, ask_cents) values (gen_random_uuid(), 'Nova', '2', -1)`), /check constraint/)
await fails(as('authenticated', C, `update public.listing_follows set ask_cents = 1`), /permission denied/)
await fails(as('anon', null, 'select * from public.listing_follows'), /permission denied/)
assert.deepEqual((await as('authenticated', C, 'select title, issue, ask_cents, for_trade from public.listing_follows')).rows, [{ title: 'Nova', issue: '1', ask_cents: 2500, for_trade: false }])
assert.equal((await as('authenticated', D, 'select * from public.listing_follows')).rows.length, 0)
assert.equal((await as('authenticated', D, 'delete from public.listing_follows returning 1')).rows.length, 0)
await as('authenticated', C, `insert into public.listing_follows (book_id, title, issue) values (gen_random_uuid(), 'A book since removed', '9')`)
assert.equal((await as('authenticated', C, 'select * from public.listing_follows')).rows.length, 2)
assert.equal((await as('authenticated', C, 'delete from public.listing_follows returning 1')).rows.length, 2)

// Offers: C sells, D buys, F is nobody to them. Every change goes through the functions.
const forSale = (await as('authenticated', C, `insert into public.books (title, issue, title_key, issue_key, paid_cents, for_sale, ask_cents) values ('Rom', '1', 'rom', '1', 500, true, 5000) returning id`)).rows[0].id
const unlisted = (await as('authenticated', C, `insert into public.books (title, issue, title_key, issue_key, paid_cents) values ('Rom', '2', 'rom', '2', 500) returning id`)).rows[0].id
await fails(as('authenticated', C, 'select public.make_offer($1, 4000)', [forSale]), /your own listing/)
await fails(as('authenticated', D, 'select public.make_offer($1, 4000)', [unlisted]), /no longer listed/)
await fails(as('authenticated', D, 'select public.make_offer($1, 50)', [forSale]), /Offer \$1\.00 or more/)
await fails(as('anon', null, 'select public.make_offer($1, 4000)', [forSale]), /permission denied/)
const offer = (await as('authenticated', D, `select public.make_offer($1, 4000, '  Would you take 40?  ') as id`, [forSale])).rows[0].id
await fails(as('authenticated', D, `insert into public.offers (book_id, seller_id, buyer_id, title, issue, amount_cents, last_by) values ($1, $2, $3, 'Rom', '1', 100, $3)`, [forSale, C, D]), /permission denied/)
await fails(as('authenticated', D, `update public.offers set status = 'accepted'`), /permission denied/)
await fails(as('authenticated', D, `insert into public.offer_messages (offer_id, sender_id, body) values ($1, $2, 'hi')`, [offer, D]), /permission denied/)
const seen = async (who) => (await as('authenticated', who, 'select status, amount_cents, counter_cents, ask_cents, last_by, title from public.offers')).rows
assert.deepEqual(await seen(D), [{ status: 'open', amount_cents: 4000, counter_cents: null, ask_cents: 5000, last_by: D, title: 'Rom' }])
assert.equal((await seen(C)).length, 1); assert.equal((await seen(F)).length, 0)
assert.deepEqual((await as('authenticated', C, 'select body, sender_id from public.offer_messages')).rows, [{ body: 'Would you take 40?', sender_id: D }])
assert.equal((await as('authenticated', F, 'select * from public.offer_messages')).rows.length, 0)
await fails(as('anon', null, 'select * from public.offers'), /permission denied/)
// The buyer cannot accept their own offer; an outsider cannot act or speak at all.
await fails(as('authenticated', D, `select public.offer_respond($1, 'accept')`, [offer]), /not waiting on you/)
await fails(as('authenticated', F, `select public.offer_respond($1, 'accept')`, [offer]), /No such offer/)
await fails(as('authenticated', F, `select public.offer_say($1, 'let me in')`, [offer]), /No such offer/)
await fails(as('authenticated', C, `select public.offer_respond($1, 'counter', 10)`, [offer]), /Name a price/)
// Seller counters; then it waits on the buyer, who offers again; seller counters again; buyer accepts the seller's price.
await as('authenticated', C, `select public.offer_respond($1, 'counter', 4700)`, [offer])
await fails(as('authenticated', C, `select public.offer_respond($1, 'accept')`, [offer]), /not waiting on you/)
assert.equal((await as('authenticated', D, `select public.make_offer($1, 4300) as id`, [forSale])).rows[0].id, offer)   // same thread
assert.deepEqual((await seen(C)).map((o) => [o.status, o.amount_cents, o.counter_cents, o.last_by]), [['open', 4300, null, D]])
await as('authenticated', C, `select public.offer_respond($1, 'counter', 4500)`, [offer])
await as('authenticated', C, `select public.offer_say($1, 'Meet in the middle?')`, [offer])
await fails(as('authenticated', C, `select public.offer_say($1, '   ')`, [offer]), /Write a message/)
await as('authenticated', D, `select public.offer_respond($1, 'accept')`, [offer])
assert.deepEqual((await seen(C)).map((o) => [o.status, o.amount_cents, o.last_by]), [['accepted', 4500, D]])
// Once accepted it is settled: no new offer, no withdrawal, but they can still talk.
await fails(as('authenticated', D, 'select public.make_offer($1, 100)', [forSale]), /already been accepted/)
await fails(as('authenticated', D, `select public.offer_respond($1, 'withdraw')`, [offer]), /not waiting on you/)
await as('authenticated', D, `select public.offer_say($1, 'Sending payment tonight')`, [offer])
assert.equal((await as('authenticated', D, 'select * from public.offer_messages')).rows.length, 3)
// What is new to whom: the buyer spoke last, so the seller has not seen it until they look.
const unread = async (who) => (await as('authenticated', who, `select count(*)::int n from public.offers where last_by <> $1 and coalesce(case when buyer_id = $1 then buyer_seen_at else seller_seen_at end, 'epoch') < updated_at`, [who])).rows[0].n
assert.equal(await unread(C), 1); assert.equal(await unread(D), 0)
await as('authenticated', F, 'select public.offer_seen($1)', [offer]); assert.equal(await unread(C), 1)   // an outsider looking changes nothing
await as('authenticated', C, 'select public.offer_seen($1)', [offer]); assert.equal(await unread(C), 0)
// A second buyer has their own thread; declining and withdrawing; the thread outlives the book.
const second = (await as('authenticated', F, 'select public.make_offer($1, 3000) as id', [forSale])).rows[0].id
assert.notEqual(second, offer); await as('authenticated', C, `select public.offer_respond($1, 'decline')`, [second])
assert.equal((await as('authenticated', F, 'select public.make_offer($1, 3500) as id', [forSale])).rows[0].id, second)
await as('authenticated', F, `select public.offer_respond($1, 'withdraw')`, [second])
assert.deepEqual((await as('authenticated', F, 'select status, amount_cents from public.offers')).rows, [{ status: 'withdrawn', amount_cents: 3500 }])
await as('authenticated', C, 'delete from public.books where id = $1', [forSale])
assert.equal((await seen(D)).length, 1)

// The lasting record of comics: every book leaves a line, corrections follow it, and it stays when the book goes.
const linesBefore = (await db.query('select count(*)::int n from public.comic_records')).rows[0].n
assert.equal((await db.query('select count(*)::int n from public.comic_records where removed_at is null')).rows[0].n, (await db.query('select count(*)::int n from public.books')).rows[0].n)   // one live line per book
assert.ok(linesBefore > (await db.query('select count(*)::int n from public.books')).rows[0].n)   // books removed earlier in these tests left their lines
const keptBooks = (await as('authenticated', C, `insert into public.books (title, issue, title_key, issue_key, publisher, paid_cents, cover_price_cents) values ('Alpha Flight', '1', 'alpha flight', '1', 'Marvel', 100, 60), ('Alpha Flight', '1', 'alpha flight', '1', 'Marvel', 100, 60) returning id`)).rows.map((r) => r.id)
await as('authenticated', C, `update public.books set year = 1983, variant = 'Newsstand' where id = $1`, [keptBooks[0]])
await as('authenticated', C, `update public.books set paid_cents = 250 where id = $1`, [keptBooks[1]])   // not a detail of the comic: nothing to record
const comicLine = async (id) => (await db.query('select title, issue, publisher, year, variant, cover_price_cents, removed_at is not null as removed from public.comic_records where book_id = $1', [id])).rows[0]
assert.deepEqual(await comicLine(keptBooks[0]), { title: 'Alpha Flight', issue: '1', publisher: 'Marvel', year: 1983, variant: 'Newsstand', cover_price_cents: 60, removed: false })
await as('authenticated', C, 'delete from public.books where id = $1', [keptBooks[0]])
assert.deepEqual(await comicLine(keptBooks[0]), { title: 'Alpha Flight', issue: '1', publisher: 'Marvel', year: 1983, variant: 'Newsstand', cover_price_cents: 60, removed: true })
assert.equal((await db.query('select count(*)::int n from public.comic_records')).rows[0].n, linesBefore + 2)
// No owner is kept, and members cannot read or change the record.
assert.ok(!(await db.query(`select column_name from information_schema.columns where table_name = 'comic_records'`)).rows.some((c) => /owner|member|user/.test(c.column_name)))
await fails(as('authenticated', C, 'select * from public.comic_records'), /permission denied/)
await fails(as('authenticated', C, 'delete from public.comic_records'), /permission denied/)
await fails(as('authenticated', C, `select * from public.admin_comic_list('', 10, 0)`), /permission denied/)
const knownComics = (await as('service_role', null, `select * from public.admin_comic_list('alpha', 10, 0)`)).rows
assert.deepEqual(knownComics.map((k) => [k.title, k.issue, k.variant, Number(k.ever_added), Number(k.in_collections), k.year]), [['Alpha Flight', '1', null, 1, 1, null], ['Alpha Flight', '1', 'Newsstand', 1, 0, 1983]])

// Stock covers: only an address on the catalog's picture server can be stored, and listings carry it.
const noPhoto = (await as('authenticated', C, `insert into public.books (title, issue, title_key, issue_key, paid_cents, for_sale, ask_cents) values ('Dazzler', '1', 'dazzler', '1', 100, true, 900) returning id`)).rows[0].id
await as('authenticated', C, `update public.books set stock_cover = 'https://files1.comics.org/img/gcd/covers_by_id/1818/w400/1818881.jpg' where id = $1`, [noPhoto])
await fails(as('authenticated', C, `update public.books set stock_cover = 'https://evil.example/pixel.gif' where id = $1`, [noPhoto]), /check constraint/)
await fails(as('authenticated', C, `update public.books set stock_cover = 'https://files1.comics.org.evil.example/x.jpg' where id = $1`, [noPhoto]), /check constraint/)
await fails(as('authenticated', C, `update public.books set stock_cover = 'https://files1.comics.org/x.jpg?next=https://evil.example' where id = $1`, [noPhoto]), /check constraint/)
assert.equal((await as('authenticated', D, 'select stock_cover from public.listings where id = $1', [noPhoto])).rows[0].stock_cover, 'https://files1.comics.org/img/gcd/covers_by_id/1818/w400/1818881.jpg')
await as('authenticated', C, 'delete from public.books where id = $1', [noPhoto])

// Admin dashboard: only the server can read the admin list or call the dashboard functions.
await fails(as('authenticated', F, 'select * from public.admins'), /permission denied/)
await fails(as('authenticated', F, 'insert into public.admins (member_id) values ($1)', [F]), /permission denied/)
await fails(as('anon', null, 'select * from public.admins'), /permission denied/)
for (const call of ['admin_overview()', 'admin_member_list()', `admin_book_list('', null, 10, 0, false, false)`]) {
  await fails(as('authenticated', F, `select * from public.${call}`), /permission denied/)
  await fails(as('anon', null, `select * from public.${call}`), /permission denied/)
}
await as('service_role', null, 'insert into public.admins (member_id) values ($1)', [F])
await db.query(`update auth.users set email = 'f@example.com', email_confirmed_at = now(), last_sign_in_at = now() where id = $1`, [F])
const everyone = (await db.query('select count(*)::int n from public.profiles')).rows[0].n
const everyBook = (await db.query('select count(*)::int n from public.books')).rows[0].n
const ov = (await as('service_role', null, 'select * from public.admin_overview()')).rows[0]
assert.equal(ov.members, everyone); assert.equal(ov.books, everyBook)
assert.ok(ov.grades_month >= 1 && ov.reads_month >= 2)
assert.ok(Number(ov.read_tokens_in) >= 2300 && Number(ov.read_tokens_out) >= 90)
const mem = (await as('service_role', null, 'select * from public.admin_member_list()')).rows
assert.equal(mem.length, everyone)
const mf = mem.find((m) => m.id === F), mg = mem.find((m) => m.id === G)
assert.deepEqual([mf.email, mf.confirmed, mf.plan, mf.is_admin, mf.grades_month, mf.reads_month], ['f@example.com', true, 'pro', true, 1, 2])
assert.deepEqual([mg.email, mg.confirmed, mg.plan, mg.is_admin, mg.last_login], [null, false, 'free', false, null])
// Unlimited AI: members can see the mark but not set it; the dashboard shows it, with what each member paid and values.
assert.deepEqual([mf.unlimited_ai, mg.unlimited_ai], [false, false])
await fails(as('authenticated', F, 'update public.memberships set unlimited_ai = true'), /permission denied/)
await as('service_role', null, 'update public.memberships set unlimited_ai = true where member_id = $1', [F])
assert.deepEqual((await as('authenticated', F, 'select plan, unlimited_ai from public.memberships')).rows, [{ plan: 'pro', unlimited_ai: true }])
assert.equal((await as('service_role', null, 'select * from public.admin_member_list()')).rows.find((m) => m.id === F).unlimited_ai, true)
// A book with no purchase price counts for its cover price, in both totals; the price data is left alone.
const cp = (await as('authenticated', G, `insert into public.books (title, issue, title_key, issue_key, cover_price_cents) values ('Rom', '1', 'rom', '1', 40) returning id`)).rows[0]
assert.equal((await points(`book_id = '${cp.id}'`)).length, 0)
const mg2 = (await as('service_role', null, 'select * from public.admin_member_list()')).rows.find((m) => m.id === G)
assert.deepEqual([Number(mg2.paid_cents), Number(mg2.value_cents)], [40, 40])
await as('authenticated', G, 'update public.books set paid_cents = 500 where id = $1', [cp.id])
const mg3 = (await as('service_role', null, 'select * from public.admin_member_list()')).rows.find((m) => m.id === G)
assert.deepEqual([Number(mg3.paid_cents), Number(mg3.value_cents)], [500, 500])
await fails(as('authenticated', G, 'update public.books set cover_price_cents = 0 where id = $1', [cp.id]), /check constraint/)
await as('authenticated', G, 'delete from public.books where id = $1', [cp.id])
const sums = (await db.query('select owner_id, sum(paid_cents)::bigint paid, sum(case when value_cents > 0 then value_cents else paid_cents end)::bigint worth from public.books group by owner_id')).rows
assert.ok(sums.length >= 1 && sums.some((r) => Number(r.paid) > 0))
for (const r of sums) { const m = mem.find((x) => x.id === r.owner_id); assert.equal(Number(m.paid_cents), Number(r.paid)); assert.equal(Number(m.value_cents), Number(r.worth)) }
assert.deepEqual([Number(mg.paid_cents), Number(mg.value_cents)], [0, 0])
assert.equal(mem.reduce((n, m) => n + m.books, 0), everyBook)
const all = (await as('service_role', null, `select * from public.admin_book_list('', null, 500, 0, false, false)`)).rows
assert.equal(all.length, everyBook); assert.ok(all.every((b) => Number(b.total) === everyBook && b.handle))
const raw = (await db.query('select id, paid_cents, value_cents, bought_on from public.books')).rows
for (const b of all) { const r = raw.find((x) => x.id === b.id); assert.deepEqual([b.paid_cents, b.value_cents, String(b.bought_on)], [r.paid_cents, r.value_cents, String(r.bought_on)]) }
const someone = all[0]
const theirs = (await as('service_role', null, `select * from public.admin_book_list(null, $1, 500, 0, false, false)`, [someone.owner_id])).rows
assert.ok(theirs.length >= 1 && theirs.every((b) => b.owner_id === someone.owner_id) && Number(theirs[0].total) === theirs.length)
const found = (await as('service_role', null, `select * from public.admin_book_list($1, null, 500, 0, false, false)`, ['  ' + someone.title.toUpperCase() + ' #' + someone.issue])).rows
assert.ok(found.some((b) => b.id === someone.id) && found.every((b) => b.title.toLowerCase() === someone.title.toLowerCase()))
assert.equal((await as('service_role', null, `select * from public.admin_book_list('100%', null, 500, 0, false, false)`)).rows.length, 0)   // % is not a wildcard
const capullo = (await as('service_role', null, `select * from public.admin_book_list('capullo', null, 500, 0, false, false)`)).rows
assert.deepEqual(capullo.map((b) => [b.title, b.issue, b.signature, b.signed_by, b.remarked]), [['Spawn', '2', 'uncertified', 'Greg Capullo', false]])
assert.equal((await as('service_role', null, `select * from public.admin_book_list($1, null, 500, 0, false, false)`, [someone.handle])).rows.length, theirs.length)
// The Longbox recommended price: set by the server only; a member reads it for their own book and nobody else's.
const priceMe = all.find((b) => b.owner_id === C), other = all.find((b) => b.owner_id !== C)
assert.ok(priceMe && other && all.every((b) => b.longbox_cents === null))
await fails(as('authenticated', C, 'insert into public.book_prices (book_id, cents) values ($1, 100)', [priceMe.id]), /permission denied/)
await as('service_role', null, 'insert into public.book_prices (book_id, cents, set_by) values ($1, 12550, $2), ($3, 999, $2)', [priceMe.id, F, other.id])
await fails(as('authenticated', C, 'update public.book_prices set cents = 9999999'), /permission denied/)
await fails(as('authenticated', C, 'delete from public.book_prices'), /permission denied/)
await fails(as('anon', null, 'select * from public.book_prices'), /permission denied/)
assert.deepEqual((await as('authenticated', C, 'select book_id, cents from public.book_prices')).rows, [{ book_id: priceMe.id, cents: 12550 }])
await fails(as('service_role', null, 'update public.book_prices set cents = 0 where book_id = $1', [priceMe.id]), /check constraint/)
const afterPrice = (await as('service_role', null, `select * from public.admin_book_list('', null, 500, 0, false, false)`)).rows
assert.equal(afterPrice.find((b) => b.id === priceMe.id).longbox_cents, 12550); assert.equal(afterPrice.filter((b) => b.longbox_cents !== null).length, 2)
const unpriced = (await as('service_role', null, `select * from public.admin_book_list('', null, 500, 0, true, false)`)).rows
assert.equal(unpriced.length, everyBook - 2); assert.ok(unpriced.every((b) => b.longbox_cents === null && Number(b.total) === everyBook - 2))
// A Longbox price becomes that book's value in the member's total, whatever they typed themselves.
const worthOf = async (uid) => Number((await as('service_role', null, 'select * from public.admin_member_list()')).rows.find((m) => m.id === uid).value_cents)
const plain = async (uid) => Number((await db.query('select coalesce(sum(case when value_cents > 0 then value_cents when paid_cents > 0 then paid_cents else coalesce(cover_price_cents, 0) end), 0) n from public.books where owner_id = $1', [uid])).rows[0].n)
const ownFigure = async (id) => Number((await db.query('select case when value_cents > 0 then value_cents when paid_cents > 0 then paid_cents else coalesce(cover_price_cents, 0) end n from public.books where id = $1', [id])).rows[0].n)
assert.equal(await worthOf(C), (await plain(C)) - (await ownFigure(priceMe.id)) + 12550)
await as('service_role', null, 'delete from public.book_prices where book_id = $1', [priceMe.id])
assert.equal(await worthOf(C), await plain(C))
await as('service_role', null, 'insert into public.book_prices (book_id, cents, set_by) values ($1, 12550, $2)', [priceMe.id, F])
await as('authenticated', other.owner_id, 'delete from public.books where id = $1', [other.id])   // the price goes with the book
assert.equal((await db.query('select count(*)::int n from public.book_prices')).rows[0].n, 1)

// Possible duplicates: the same member holding the same title, issue and variant more than once.
const base = (await as('service_role', null, `select * from public.admin_book_list('', null, 500, 0, false, false)`)).rows
const dupBefore = base.filter((b) => b.copies > 1).length
const lone = base.find((b) => b.copies === 1 && b.variant === null)
const twin = (await as('authenticated', lone.owner_id, `insert into public.books (title, issue, title_key, issue_key) select upper(title), issue, title_key, issue_key from public.books where id = $1 returning id`, [lone.id])).rows[0]
const cousin = (await as('authenticated', lone.owner_id, `insert into public.books (title, issue, title_key, issue_key, variant) select title, issue, title_key, issue_key, 'Cover B' from public.books where id = $1 returning id`, [lone.id])).rows[0]
const dups = (await as('service_role', null, `select * from public.admin_book_list('', null, 500, 0, false, true)`)).rows
assert.equal(dups.length, dupBefore + 2); assert.ok(dups.every((b) => b.copies > 1 && Number(b.total) === dups.length))
assert.deepEqual(dups.filter((b) => [lone.id, twin.id, cousin.id].includes(b.id)).map((b) => b.copies), [2, 2])   // the variant is not a duplicate
const withTwin = (await as('service_role', null, `select * from public.admin_book_list('', null, 500, 0, false, false)`)).rows
assert.equal(withTwin.find((b) => b.id === cousin.id).copies, 1)
// The server deleting one of them (the admin's Delete button) clears the flag on the other.
await as('service_role', null, 'delete from public.books where id = any($1)', [[twin.id, cousin.id]])
assert.equal((await as('service_role', null, `select * from public.admin_book_list('', null, 500, 0, false, true)`)).rows.length, dupBefore)
// The functions this replaced are still there, and still closed to members.
await fails(as('authenticated', F, `select * from public.admin_books('', null, 10, 0)`), /permission denied/)
await fails(as('authenticated', F, 'select * from public.admin_members()'), /permission denied/)

const paged = (await as('service_role', null, `select * from public.admin_book_list('', null, 1, 1, false, false)`)).rows
const left = all.filter((b) => b.id !== other.id)
assert.equal(paged.length, Math.min(1, left.length - 1)); if (paged.length) assert.equal(paged[0].id, left[1].id)

// PriceCharting reference figures: for the server only. No member, admin or not, can read or write them.
for (const who of [['authenticated', F], ['authenticated', C], ['anon', null]]) {
  await fails(as(who[0], who[1], 'select * from public.price_refs'), /permission denied/)
  await fails(as(who[0], who[1], `insert into public.price_refs (ref_key, title, issue, status) values ('x men|1|1991', 'X-Men', '1', 'none')`), /permission denied/)
  await fails(as(who[0], who[1], 'delete from public.price_refs'), /permission denied/)
  await fails(as(who[0], who[1], 'select * from public.price_ref_todo(5)'), /permission denied/)
}
// Every issue in any collection waits once, however many copies there are; a looked-up issue stops waiting.
const issuesNow = (await db.query(`select count(distinct coalesce(title_key, lower(title)) || '|' || coalesce(issue_key, lower(issue)) || '|' || coalesce(year, 0))::int n from public.books`)).rows[0].n
const todoAll = (await as('service_role', null, 'select * from public.price_ref_todo(50)')).rows
assert.ok(issuesNow >= 2); assert.equal(todoAll.length, Math.min(issuesNow, 50)); assert.ok(todoAll.every((t) => Number(t.waiting) === issuesNow))
assert.equal(new Set(todoAll.map((t) => t.ref_key)).size, todoAll.length)
const pick = todoAll[0]
assert.equal(pick.ref_key.split('|').length, 3); assert.equal(pick.ref_key.split('|')[2], String(pick.year ?? 0))
assert.equal((await as('service_role', null, 'select * from public.price_ref_todo(1)')).rows.length, 1)
await as('service_role', null, `insert into public.price_refs (ref_key, title, issue, year, status, product_id, product_name, console_name, prices) values ($1, $2, $3, $4, 'found', '77', 'A Comic #1 (1990)', 'Comic Books A Comic', '{"raw": 1250, "9.8": 8500}')`, [pick.ref_key, pick.title, pick.issue, pick.year])
const todoLess = (await as('service_role', null, 'select * from public.price_ref_todo(50)')).rows
assert.ok(!todoLess.some((t) => t.ref_key === pick.ref_key)); assert.ok(todoLess.every((t) => Number(t.waiting) === issuesNow - 1))
// A figure older than 30 days is looked up again.
await as('service_role', null, `update public.price_refs set fetched_at = now() - interval '31 days' where ref_key = $1`, [pick.ref_key])
assert.ok((await as('service_role', null, 'select * from public.price_ref_todo(50)')).rows.some((t) => t.ref_key === pick.ref_key))
await fails(as('service_role', null, `insert into public.price_refs (ref_key, title, issue, status) values ('a|1|0', 'A', '1', 'maybe')`), /check constraint/)
// Nothing about a reference figure reaches a book's Longbox price or the member's own lists.
assert.equal((await db.query('select count(*)::int n from public.book_prices where cents = 1250 or cents = 8500')).rows[0].n, 0)
// The admin's delete-all empties it.
await as('service_role', null, `delete from public.price_refs where ref_key <> ''`)
assert.equal((await db.query('select count(*)::int n from public.price_refs')).rows[0].n, 0)

// Problem reports: a member files as themselves and reads their own; only the server changes or removes one.
await as('authenticated', F, `insert into public.issue_reports (page, body) values ('/series', 'Two runs show as one series')`)
await fails(as('authenticated', F, `insert into public.issue_reports (reporter_id, page, body) values ('${C}', '/series', 'Filed as someone else')`), /row-level security/)
await fails(as('authenticated', F, `insert into public.issue_reports (page, body, status) values ('/series', 'Already done', 'done')`), /row-level security/)
await fails(as('authenticated', F, `insert into public.issue_reports (page, body) values ('/series', 'Hi')`), /check constraint/)
await fails(as('anon', null, `insert into public.issue_reports (reporter_id, page, body) values ('${F}', '/series', 'From a visitor')`), /permission denied/)
assert.equal((await as('authenticated', F, 'select body, status from public.issue_reports')).rows.length, 1)
assert.equal((await as('authenticated', C, 'select * from public.issue_reports')).rows.length, 0)
await fails(as('authenticated', F, `update public.issue_reports set status = 'done'`), /permission denied/)
await fails(as('authenticated', F, 'delete from public.issue_reports'), /permission denied/)
await as('service_role', null, `update public.issue_reports set status = 'done', done_at = now()`)
assert.equal((await as('authenticated', F, 'select status from public.issue_reports')).rows[0].status, 'done')

// The Marketplace is public: a visitor with no login can read listings, and nothing else about a collection.
const listedNow = (await db.query('select count(*)::int n from public.listings')).rows[0].n
assert.equal((await as('anon', null, 'select id, seller, title, ask_cents from public.listings')).rows.length, listedNow)
assert.equal((await as('anon', null, 'select * from public.books')).rows.length, 0)
for (const hidden of ['connection_books', 'book_prices', 'series_runs', 'wishlist']) {
  // Either the visitor may not read the table at all, or its rules show them no rows.
  const seen = await as('anon', null, `select * from public.${hidden}`).then((r) => r.rows.length, () => 0)
  assert.equal(seen, 0, `a visitor can read ${hidden}`)
}
await fails(as('anon', null, `update public.listings set ask_cents = 1`), /permission denied|cannot update view/)

// Boxes and filing: a member's own, on their own books, and never part of what other people can see.
{
  const mine = (await db.query('select id, owner_id from public.books limit 1')).rows[0]
  const stranger = mine.owner_id === C ? F : C
  await as('authenticated', mine.owner_id, `update public.books set box = 'Box 3', filed_under = 'Spider-Man' where id = $1`, [mine.id])
  assert.deepEqual((await as('authenticated', mine.owner_id, 'select box, filed_under from public.books where id = $1', [mine.id])).rows[0], { box: 'Box 3', filed_under: 'Spider-Man' })
  await as('authenticated', stranger, `update public.books set box = 'Mine now' where id = $1`, [mine.id])   // matches no row of theirs
  assert.equal((await db.query('select box from public.books where id = $1', [mine.id])).rows[0].box, 'Box 3')
  await fails(as('authenticated', mine.owner_id, `update public.books set box = '' where id = $1`, [mine.id]), /check constraint/)
  await fails(as('authenticated', mine.owner_id, `update public.books set filed_under = repeat('x', 41) where id = $1`, [mine.id]), /check constraint/)
  for (const view of ['listings', 'connection_books']) {
    const columns = (await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [view])).rows.map((r) => r.column_name)
    assert.ok(!columns.includes('box') && !columns.includes('filed_under'), `${view} shows a member's boxes`)
  }
  // How the collection page was last arranged is kept with the member's private details.
  await as('authenticated', mine.owner_id, `insert into public.member_details (id, shelf_group, shelf_sort) values ($1, 'box', 'series') on conflict (id) do update set shelf_group = excluded.shelf_group, shelf_sort = excluded.shelf_sort`, [mine.owner_id])
  assert.deepEqual((await as('authenticated', mine.owner_id, 'select shelf_group, shelf_sort from public.member_details where id = $1', [mine.owner_id])).rows[0], { shelf_group: 'box', shelf_sort: 'series' })
  assert.equal((await as('authenticated', mine.owner_id, 'select shelf_hide_sale from public.member_details where id = $1', [mine.owner_id])).rows[0].shelf_hide_sale, false)
  await as('authenticated', mine.owner_id, 'update public.member_details set shelf_hide_sale = true where id = $1', [mine.owner_id])
  assert.equal((await as('authenticated', mine.owner_id, 'select shelf_hide_sale from public.member_details where id = $1', [mine.owner_id])).rows[0].shelf_hide_sale, true)
  assert.equal((await as('authenticated', stranger, 'select shelf_group from public.member_details where id = $1', [mine.owner_id])).rows.length, 0)
  await as('authenticated', mine.owner_id, `update public.books set box = null, filed_under = null where id = $1`, [mine.id])
}

// A member's ratings of their comics are theirs alone, follow the book when it is renamed, and outlive it.
{
  const me = (await db.query('select owner_id from public.books limit 1')).rows[0].owner_id
  const stranger = me === C ? F : C
  const book = (await as('authenticated', me, `insert into public.books (title, issue, title_key, issue_key) values ('Rated Book', '7', 'rated book', '7') returning id`)).rows[0]
  const theirs = (await as('authenticated', stranger, `insert into public.books (title, issue, title_key, issue_key) values ('Their Book', '1', 'their book', '1') returning id`)).rows[0]
  const rate = (uid, bookId, extra = '') => as('authenticated', uid, `insert into public.comic_ratings (book_id, title, issue, title_key, issue_key, tier, rank${extra ? ', owner_id' : ''}) values ($1, 'Rated Book', '7', 'rated book', '7', 1, 0${extra}) returning id`, [bookId])
  const rating = (await rate(me, book.id)).rows[0]
  // One rating per book; not of someone else's book; not in someone else's name; only the three tiers.
  await fails(rate(me, book.id), /duplicate key|unique/)
  await fails(rate(me, theirs.id), /row-level security/)
  await fails(rate(stranger, null, `, '${me}'`), /row-level security/)
  await fails(as('authenticated', me, `update public.comic_ratings set tier = 4 where id = $1`, [rating.id]), /check constraint/)
  await fails(as('authenticated', me, `update public.comic_ratings set book_id = $2 where id = $1`, [rating.id, theirs.id]), /row-level security/)
  // Nobody else can see, change or remove it, and it is not open to the public.
  assert.equal((await as('authenticated', stranger, 'select count(*)::int n from public.comic_ratings')).rows[0].n, 0)
  assert.equal((await as('authenticated', stranger, `update public.comic_ratings set tier = 3 where id = $1 returning id`, [rating.id])).rows.length, 0)
  assert.equal((await as('authenticated', stranger, `delete from public.comic_ratings where id = $1 returning id`, [rating.id])).rows.length, 0)
  await fails(as('anon', null, 'select count(*) from public.comic_ratings'), /permission denied/)
  assert.equal((await as('authenticated', me, 'select count(*)::int n from public.comic_ratings')).rows[0].n, 1)
  // The owner can move it.
  await as('authenticated', me, `update public.comic_ratings set tier = 2, rank = -0.5 where id = $1`, [rating.id])
  // Renaming the book renames the rating, whoever renames it: the owner, or Longbox filing it in the right run.
  await as('authenticated', me, `update public.books set title = 'Rated Book (2024)', title_key = 'rated book 2024' where id = $1`, [book.id])
  assert.deepEqual((await as('authenticated', me, 'select title, issue, title_key, issue_key, tier, rank from public.comic_ratings where id = $1', [rating.id])).rows[0], { title: 'Rated Book (2024)', issue: '7', title_key: 'rated book 2024', issue_key: '7', tier: 2, rank: -0.5 })
  await as('service_role', null, `update public.books set issue = '8', issue_key = '8' where id = $1`, [book.id])
  assert.equal((await as('authenticated', me, 'select issue_key from public.comic_ratings where id = $1', [rating.id])).rows[0].issue_key, '8')
  // A change that is not to the name leaves the rating alone, and a book with no keys does not break it.
  await as('authenticated', me, `update public.books set box = 'Long box 1' where id = $1`, [book.id])
  await as('service_role', null, `update public.books set title = 'Rated Book', title_key = null where id = $1`, [book.id])
  assert.deepEqual((await as('authenticated', me, 'select title, title_key from public.comic_ratings where id = $1', [rating.id])).rows[0], { title: 'Rated Book', title_key: 'rated book 2024' })
  await fails(as('authenticated', me, 'select public.rating_follows_book()'), /permission denied|trigger/)
  // The rating stays when the book leaves the collection, without the book.
  await as('authenticated', me, 'delete from public.books where id = $1', [book.id])
  assert.deepEqual((await as('authenticated', me, 'select book_id, title from public.comic_ratings where id = $1', [rating.id])).rows[0], { book_id: null, title: 'Rated Book' })
  assert.equal((await as('authenticated', me, 'delete from public.comic_ratings where id = $1 returning id', [rating.id])).rows.length, 1)
  await as('authenticated', stranger, 'delete from public.books where id = $1', [theirs.id])
}

// The release calendar is public: a visitor can read it, and neither a visitor nor a member can change it.
{
  await db.query(`insert into public.release_weeks (week_start, issues) values ('2031-01-06', '[{"s":"Test Comic","k":"test comic","y":2031,"n":"1","d":"2031-01-08"}]') on conflict (week_start) do nothing`)
  for (const [role, uid] of [['anon', null], ['authenticated', C]]) {
    assert.equal((await as(role, uid, `select issues->0->>'s' as s from public.release_weeks where week_start = '2031-01-06'`)).rows[0].s, 'Test Comic')
    await fails(as(role, uid, `update public.release_weeks set issues = '[]' where week_start = '2031-01-06'`), /permission denied/)
    await fails(as(role, uid, `insert into public.release_weeks (week_start) values ('2031-01-13')`), /permission denied/)
    await fails(as(role, uid, `delete from public.release_weeks where week_start = '2031-01-06'`), /permission denied/)
    await fails(as(role, uid, `select public.claim_release_week('2031-01-13')`), /permission denied/)
  }
  await db.query(`delete from public.release_weeks where week_start = '2031-01-06'`)
}

// The characters a member follows are theirs alone: one follow per character, and nobody else can see or remove it.
{
  const me = C, stranger = F
  const follow = (uid, name, key, owner) => as('authenticated', uid, `insert into public.character_follows (character, character_key${owner ? ', owner_id' : ''}) values ($1, $2${owner ? `, '${owner}'` : ''})`, [name, key])
  await follow(me, 'Spider-Man', 'spider man')
  await fails(follow(me, 'Spider-Man', 'spider man'), /duplicate key|unique/)
  await fails(follow(stranger, 'Spider-Man', 'spider man', me), /row-level security/)
  await fails(follow(me, '', 'x'), /check constraint/)
  await fails(follow(me, 'x'.repeat(41), 'x'), /check constraint/)
  await follow(stranger, 'Spider-Man', 'spider man')
  assert.deepEqual((await as('authenticated', me, 'select character from public.character_follows')).rows, [{ character: 'Spider-Man' }])
  assert.equal((await as('authenticated', stranger, `delete from public.character_follows where owner_id = '${me}' returning character`)).rows.length, 0)
  await fails(as('authenticated', me, `update public.character_follows set character = 'Hulk'`), /permission denied/)
  await fails(as('anon', null, 'select count(*) from public.character_follows'), /permission denied/)
  assert.equal((await as('authenticated', me, `delete from public.character_follows where character_key = 'spider man' returning character`)).rows.length, 1)
  assert.equal((await as('authenticated', stranger, 'select count(*)::int n from public.character_follows')).rows[0].n, 1)
  await as('authenticated', stranger, 'delete from public.character_follows')
  // which new series a member has been told about is kept with their private details
  await as('authenticated', me, `insert into public.member_details (id, character_seen) values ($1, '{"a#2026","b#"}') on conflict (id) do update set character_seen = excluded.character_seen`, [me])
  assert.deepEqual((await as('authenticated', me, 'select character_seen from public.member_details where id = $1', [me])).rows[0].character_seen, ['a#2026', 'b#'])
  assert.equal((await as('authenticated', stranger, 'select count(*)::int n from public.member_details where id = $1', [me])).rows[0].n, 0)
  await as('authenticated', me, `update public.member_details set character_seen = '{}' where id = $1`, [me])
}

// What Metron says about an upcoming issue is kept for members to read; only the server writes it.
{
  await db.query(`insert into public.release_details (issue_id, detail) values (424242, '{"url":null,"image":null,"price":"$4.99","variants":[]}')`)
  assert.equal((await as('authenticated', C, `select detail->>'price' as p from public.release_details where issue_id = 424242`)).rows[0].p, '$4.99')
  await fails(as('authenticated', C, `insert into public.release_details (issue_id, detail) values (1, '{}')`), /permission denied/)
  await fails(as('authenticated', C, `update public.release_details set detail = '{}' where issue_id = 424242`), /permission denied/)
  await fails(as('authenticated', C, `delete from public.release_details where issue_id = 424242`), /permission denied/)
  await fails(as('anon', null, 'select count(*) from public.release_details'), /permission denied/)
  await as('service_role', null, `insert into public.release_details (issue_id, detail) values (424242, '{"variants":[1]}') on conflict (issue_id) do update set detail = excluded.detail, fetched_at = now()`)
  assert.equal((await as('authenticated', C, `select jsonb_array_length(detail->'variants') as n from public.release_details where issue_id = 424242`)).rows[0].n, 1)
  await db.query('delete from public.release_details where issue_id = 424242')
}

console.log('Database rules: all checks passed')
