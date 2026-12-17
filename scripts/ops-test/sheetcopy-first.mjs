// Reading the sheets from the database copy first (SHEET_COPY_FIRST, Dec 17 2026): lib/google.js + lib/ops/sheetcopy.js on an in-memory
// Postgres (PGlite), with Google faked and every call to it counted. No network.
// Run: source scripts/ops-test/env.sh; node --import ./scripts/ce-test/register.mjs scripts/ops-test/sheetcopy-first.mjs
import { PGlite } from '@electric-sql/pglite';
import * as copy from '../../lib/ops/sheetcopy.js';
const db = new PGlite();
copy._setSql((strings, ...vals) => db.sql(strings, ...vals).then(r => r.rows));
let bad = 0; const ok = (c, m, x = '') => { if (!c) { bad++; console.error('FAIL', m, x); } else console.log('ok -', m); };
if (!(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || process.env.SHEETS_BASE)) { console.log('skip - source scripts/ops-test/env.sh first'); process.exit(0); }

// Fake Google: a sheet "S" with tabs Team, Schedule and Old (Old is deleted halfway). Counts single reads, batch reads and writes.
const tabs = { Team: [['name'], ['Floss']], Schedule: [['id'], ['E001']], Old: [['x']] };
const calls = { read: 0, batch: 0, write: 0 }; let gate = null;
const tabOf = r => decodeURIComponent(r).replace(/^'|'!.*$|'$/g, '').replace(/!.*$/, '');
globalThis.fetch = async (u, o = {}) => {
  u = String(u);
  if (/token/.test(u)) return new Response(JSON.stringify({ access_token: 'x', expires_in: 3600 }), { status: 200 });
  if (/values:batchGet/.test(u)) {
    calls.batch++; if (gate) await gate;
    const ranges = [...new URL(u).searchParams.getAll('ranges')];
    if (ranges.some(r => !(tabOf(r) in tabs))) return new Response(JSON.stringify({ error: { message: 'Unable to parse range' } }), { status: 400 });
    return new Response(JSON.stringify({ valueRanges: ranges.map(r => ({ range: r, values: JSON.parse(JSON.stringify(tabs[tabOf(r)])) })) }), { status: 200 });
  }
  if (/values:batchUpdate/.test(u) || o.method === 'PUT') {
    calls.write++; const body = JSON.parse(o.body); const d = body.data ? body.data[0] : body; tabs[tabOf(d.range || u.split('/values/')[1].split('?')[0])] = d.values; return new Response('{}', { status: 200 });
  }
  const r = u.split('/values/')[1].split('?')[0];
  calls.read++;
  if (!(tabOf(r) in tabs)) return new Response(JSON.stringify({ error: { message: 'Unable to parse range' } }), { status: 400 });
  return new Response(JSON.stringify({ values: tabs[tabOf(r)] }), { status: 200 });
};

const g = await import('../../lib/google.js?bundle=first');
const backup = (first) => ({ first, load: copy.loadCopy, loadCurrent: copy.loadCurrent, loadState: copy.loadState, markStale: copy.markStale, list: copy.copiesInUse, drop: copy.dropCopy, save: (k, v, at) => copy.saveCopy(k, v, at) });
const fresh = () => import(`../../lib/google.js?bundle=${Math.random()}`); // a new server: no memory of earlier reads

// 1. Switch off: every new server asks Google
g.setReadBackup(backup(false));
let s1 = await fresh(); await s1.readRange('S', "'Team'!A1:Y"); let s2 = await fresh(); await s2.readRange('S', "'Team'!A1:Y"); // its own range, so its background saves don't touch the tests below
ok(calls.read === 2, 'switch off: each server reads Google, as before', JSON.stringify(calls));

// 2. Switch on: the first read fills the copy, later servers read the copy
await new Promise(r => setTimeout(r, 200)); // test 1's copies are saved in the background; let them land before clearing
g.setReadBackup(backup(true)); await db.query('DELETE FROM ops_sheet_copies'); calls.read = 0;
s1 = await fresh(); const a = await s1.readRange('S', "'Team'!A1:Z"); await new Promise(r => setTimeout(r, 50));
ok(a[1][0] === 'Floss' && calls.read === 1, 'switch on: the first read goes to Google and fills the copy', JSON.stringify({ a, calls, rows: (await db.query('SELECT url, stale, saved_at FROM ops_sheet_copies')).rows }));
for (let i = 0; i < 5; i++) { const s = await fresh(); const v = await s.readRange('S', "'Team'!A1:Z"); if (v[1][0] !== 'Floss') ok(false, 'copy value'); }
ok(calls.read === 1, 'five more servers read the copy: no more Google reads', JSON.stringify(calls));

// 3. A save marks the copy out of date, and the page drawn after it sees the new value
s1 = await fresh(); await s1.writeRange('S', "'Team'!A1:Z", [['name'], ['Irene']]);
const stale = (await db.query('SELECT stale FROM ops_sheet_copies')).rows.every(r => r.stale);
ok(stale, 'a save marks the spreadsheet’s copies out of date');
calls.batch = 0; const after = await (await fresh()).readRange('S', "'Team'!A1:Z");
ok(after[1][0] === 'Irene' && calls.read === 1 && calls.batch === 1, 'the next page refreshes the spreadsheet in one batch read and shows the saved value', JSON.stringify({ after, calls }));
ok(await (await fresh()).readRange('S', "'Team'!A1:Z").then(v => v[1][0]) === 'Irene' && calls.read === 1 && calls.batch === 1, '…and the page after that reads the copy');

// 4. Saves read fresh from Google and refresh the copy too
calls.read = 0; await (await fresh()).readRange('S', "'Team'!A1:Z", { fresh: true });
ok(calls.read === 1, 'a save’s fresh read still goes to Google');

// 5. The every-minute refresh: three tabs of one spreadsheet → one batch read
await (await fresh()).readRange('S', "'Schedule'!A1:Z"); await (await fresh()).readRange('S', "'Old'!A1:Z"); await new Promise(r => setTimeout(r, 50));
tabs.Schedule = [['id'], ['E001'], ['E002']];
calls.batch = 0; calls.read = 0;
let r = await g.refreshCopies();
const n = (await db.query('SELECT count(*)::int AS n FROM ops_sheet_copies')).rows[0].n;
ok(r.reads === 1 && calls.batch === 1 && r.copies === n && n >= 3, `all ${n} copied tabs of the spreadsheet refreshed in one batch read`, JSON.stringify(r));
ok((await (await fresh()).readRange('S', "'Schedule'!A1:Z")).length === 3 && calls.read === 0, 'a hand edit in the sheet shows after the refresh, read from the copy');

// 6. A tab that's been deleted is found and dropped; the rest still refresh
delete tabs.Old; calls.batch = 0;
r = await g.refreshCopies();
const urls = (await db.query('SELECT url FROM ops_sheet_copies')).rows.map(x => decodeURIComponent(x.url));
ok(!urls.some(u => u.includes("'Old'")) && r.copies === n - 1 && r.reads <= 2 * Math.ceil(Math.log2(n)) + 1, 'a deleted tab is found by halving, dropped, and the rest refreshed (once: it isn’t asked for again)', JSON.stringify(r));
calls.batch = 0; r = await g.refreshCopies();
ok(r.reads === 1, 'the next refresh is one batch read again', JSON.stringify(r));

// 7. Race: a refresh that read before a save doesn't put the old value back
let open; gate = new Promise(res => { open = res; });
const run = g.refreshCopies();
await new Promise(res => setTimeout(res, 30));
await (await fresh()).writeRange('S', "'Team'!A1:Z", [['name'], ['Jacob']]);   // marks stale while the refresh is reading
tabs.Team = [['name'], ['Jacob']];
open(); gate = null; await run;
const row = (await db.query(`SELECT stale, sheet_values FROM ops_sheet_copies WHERE url LIKE '%Team%'`)).rows[0];
ok(row.stale === true, 'an older read can’t overwrite a newer save: the copy stays marked out of date', JSON.stringify(row));
calls.read = 0; calls.batch = 0; const seen = await (await fresh()).readRange('S', "'Team'!A1:Z");
ok(seen[1][0] === 'Jacob' && calls.read === 0 && calls.batch === 1, '…so the next page refreshes (one batch read) and shows the save', JSON.stringify(calls));

// 8. A copy older than 3 minutes isn't used
await db.query(`UPDATE ops_sheet_copies SET saved_at = now() - interval '4 minutes'`); calls.read = 0; calls.batch = 0;
await Promise.all([1, 2, 3].map(async () => (await fresh()).readRange('S', "'Team'!A1:Z")));
ok(calls.read === 0 && calls.batch === 1, 'a copy older than three minutes isn’t used as it is: the first page to need it refreshes it in one batch', JSON.stringify(calls));
const one = await fresh(); calls.batch = 0; await db.query(`UPDATE ops_sheet_copies SET saved_at = now() - interval '4 minutes'`);
await Promise.all([one.readRange('S', "'Team'!A1:Z"), one.readRange('S', "'Schedule'!A1:Z")]);
ok(calls.batch === 1, 'two tabs out of date on one server: still one batch read between them', JSON.stringify(calls));

// 9. Copies nobody reads for 14 days are dropped
await db.query(`UPDATE ops_sheet_copies SET used_at = now() - interval '15 days'`);
ok((await copy.copiesInUse()).length === 0 && (await db.query('SELECT count(*)::int AS n FROM ops_sheet_copies')).rows[0].n === 0, 'unused copies are cleared after 14 days');

// 10. The database down: pages still read Google, nothing throws
copy._setSql(() => Promise.reject(new Error('database down'))); const origErr = console.error; console.error = () => {};
calls.read = 0; const v = await (await fresh()).readRange('S', "'Team'!A1:Z").catch(e => e);
console.error = origErr;
ok(Array.isArray(v) && calls.read === 1, 'database down: the page reads Google instead');
console.log(bad ? `${bad} failed` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
