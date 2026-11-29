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
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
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
await fails(as('anon', null, 'select * from public.listings'), /permission denied/)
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

console.log('Database rules: all checks passed')
