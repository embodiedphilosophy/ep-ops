// The dashboard's lasting copy of sheet reads (Dec 2026). Google allows about 60 sheet reads a minute for the dashboard, its ~30
// scheduled jobs and the website together. When a read is refused for being over that, lib/google.js shows the last good copy instead
// of making the page wait; this keeps that copy in the dashboard's database (the same Neon database as tasks), so every server has it,
// not only the one that made the read. Display reads only: saves always read fresh. Nothing here ever stops a page: failures are ignored.
import { neon } from '@neondatabase/serverless';

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sqlFn = null, testSql = null;
// Tests only, inert unless set: SHEETCOPY_TEST_DB=pglite keeps the copy in an in-process Postgres (as ADS_TEST_DB does for Ads), held on
// globalThis so every Next bundle shares it. Neon is never used with it set.
const pgTest = () => process.env.SHEETCOPY_TEST_DB === 'pglite';
function pgliteSql() {
  const h = (globalThis.__sheetCopyPglite ||= {}), pkg = '@electric-sql/pglite';
  return (strings, ...vals) => (h.db ||= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pkg).then(({ PGlite }) => new PGlite()))
    .then(db => db.sql(strings, ...vals)).then(r => r.rows);
}
const sql = () => testSql || (sqlFn ||= pgTest() ? pgliteSql() : neon(url()));
export const sheetCopyAvailable = () => !!(testSql || pgTest() || url());
export const _setSql = f => { testSql = f; ready = null; }; // tests: an in-memory Postgres (scripts/ops-test/sheetcopy.mjs)

let ready = null;
// stale: a save went to that spreadsheet since this copy was made (lib/google.js marks it; the next read or refresh replaces it)
// used_at: when a page last read it, so the every-minute refresh only keeps the copies that are in use (Dec 17 2026)
function ensure() {
  return (ready ||= (async () => {
    await sql()`CREATE TABLE IF NOT EXISTS ops_sheet_copies (
      url text PRIMARY KEY, sheet_values jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now()
    )`;
    await sql()`ALTER TABLE ops_sheet_copies ADD COLUMN IF NOT EXISTS stale boolean NOT NULL DEFAULT false`;
    await sql()`ALTER TABLE ops_sheet_copies ADD COLUMN IF NOT EXISTS used_at timestamptz NOT NULL DEFAULT now()`;
    await sql()`ALTER TABLE ops_sheet_copies ADD COLUMN IF NOT EXISTS stale_at timestamptz`;
  })().catch(e => { ready = null; throw e; }));
}

// The values of one read, kept for the next time Google says no
// readAt: when the read that produced these values began. A read that began before the last save to that spreadsheet is older than
// the save, so it doesn't replace a copy marked out of date (the every-minute refresh can cross a save).
export async function saveCopy(key, values, readAt = null) {
  if (!sheetCopyAvailable() || !Array.isArray(values)) return;
  try {
    await ensure();
    const at = readAt ? new Date(readAt).toISOString() : new Date().toISOString();
    await sql()`INSERT INTO ops_sheet_copies (url, sheet_values, saved_at, stale) VALUES (${key}, ${JSON.stringify(values)}::jsonb, now(), false)
      ON CONFLICT (url) DO UPDATE SET sheet_values = EXCLUDED.sheet_values, saved_at = now(), stale = false
      WHERE ops_sheet_copies.stale_at IS NULL OR ops_sheet_copies.stale_at <= ${at}::timestamptz`;
  } catch (e) { console.error('Sheet copy save:', e.message); }
}

// The last good values of one read, or null (a copy older than a day isn't used: better to wait for Google than show old plans)
export async function loadCopy(key) {
  if (!sheetCopyAvailable()) return null;
  try {
    await ensure();
    const rows = await sql()`SELECT sheet_values FROM ops_sheet_copies WHERE url = ${key} AND saved_at > now() - interval '1 day'`;
    return rows[0]?.sheet_values || null;
  } catch (e) { console.error('Sheet copy load:', e.message); return null; }
}

// ---- Reading from the copy first (SHEET_COPY_FIRST=1, Dec 17 2026) ----
// Google allows the dashboard, its jobs and the website about 60 sheet reads a minute between them, and Ops reads tab by tab, so a few
// people working at once ran out (29 refusals in a day, on 15 pages). With the switch on, pages read this copy and Google is only asked
// when the copy is out of date; /api/ops/sheet-copy refreshes every copy in use once a minute with a few batch reads (lib/google.js).

// The copy if it's current: no save since it was made, and younger than maxAgeMs. Otherwise null (the caller asks Google).
const touched = new Map(); // key → when this server last noted it in use (at most every 10 minutes)
export async function loadCurrent(key, maxAgeMs) {
  const st = await loadState(key, maxAgeMs);
  return st?.current ? st.values : null;
}
// { values, current } if there is a copy at all (current: no save since and young enough), else null. A copy that exists but isn't current
// tells lib/google.js to refresh that spreadsheet in one batch read rather than read its tabs from Google one by one.
export async function loadState(key, maxAgeMs) {
  if (!sheetCopyAvailable()) return null;
  try {
    await ensure();
    const secs = Math.max(1, Math.round(maxAgeMs / 1000));
    const rows = await sql()`SELECT sheet_values, (NOT stale AND saved_at > now() - make_interval(secs => ${secs})) AS current FROM ops_sheet_copies WHERE url = ${key}`;
    if (Date.now() - (touched.get(key) || 0) > 600_000) { touched.set(key, Date.now()); sql()`UPDATE ops_sheet_copies SET used_at = now() WHERE url = ${key}`.catch(() => {}); }
    return rows[0] ? { values: rows[0].sheet_values, current: !!rows[0].current } : null;
  } catch (e) { console.error('Sheet copy load:', e.message); return null; }
}

// A save went to this spreadsheet: its copies are out of date until they're read again
export async function markStale(sheetId) {
  if (!sheetCopyAvailable() || !sheetId) return;
  try { await ensure(); await sql()`UPDATE ops_sheet_copies SET stale = true, stale_at = now() WHERE url LIKE ${`%/spreadsheets/${sheetId}/values/%`}`; }
  catch (e) { console.error('Sheet copy mark:', e.message); }
}

// The copies the every-minute refresh keeps current: read by a page in the last 2 days (only those of one spreadsheet if given).
// Copies nobody has read for 14 days are dropped.
export async function copiesInUse(sheetId = '') {
  if (!sheetCopyAvailable()) return [];
  try {
    await ensure();
    await sql()`DELETE FROM ops_sheet_copies WHERE used_at < now() - interval '14 days'`;
    const rows = sheetId
      ? await sql()`SELECT url FROM ops_sheet_copies WHERE used_at > now() - interval '2 days' AND url LIKE ${`%/spreadsheets/${sheetId}/values/%`}`
      : await sql()`SELECT url FROM ops_sheet_copies WHERE used_at > now() - interval '2 days'`;
    return rows.map(r => r.url);
  } catch (e) { console.error('Sheet copy list:', e.message); return []; }
}

// A tab that no longer exists: forget its copy
export async function dropCopy(key) {
  if (!sheetCopyAvailable()) return;
  try { await ensure(); await sql()`DELETE FROM ops_sheet_copies WHERE url = ${key}`; } catch (e) { console.error('Sheet copy drop:', e.message); }
}
