// The lasting copy of sheet reads (lib/ops/sheetcopy.js) on an in-memory Postgres (PGlite): save, overwrite, load, a day-old copy
// isn't used, odd values are ignored, and a broken database never throws. No network.
// Run: node --import ./scripts/ce-test/register.mjs scripts/ops-test/sheetcopy.mjs
import { PGlite } from '@electric-sql/pglite';
import * as copy from '../../lib/ops/sheetcopy.js';
const db = new PGlite();
copy._setSql((strings, ...vals) => db.sql(strings, ...vals).then(r => r.rows));
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } console.log('ok -', m); };
const K = 'https://sheets.googleapis.com/v4/spreadsheets/S/values/Team';
ok(await copy.loadCopy(K) === null, 'nothing kept yet');
await copy.saveCopy(K, [['name'], ['Floss']]);
ok(JSON.stringify(await copy.loadCopy(K)) === '[["name"],["Floss"]]', 'saved copy loads');
await copy.saveCopy(K, [['name'], ['Irene'], ['Jacob']]);
ok((await copy.loadCopy(K)).length === 3, 'a newer copy replaces the old one');
await db.query(`UPDATE ops_sheet_copies SET saved_at = now() - interval '2 days'`);
ok(await copy.loadCopy(K) === null, 'a copy older than a day is not used');
await copy.saveCopy(K, 'not rows');
ok(await copy.loadCopy(K) === null, 'values that are not rows are ignored');
copy._setSql(() => Promise.reject(new Error('database down')));
const origErr = console.error; console.error = () => {};
await copy.saveCopy(K, [['x']]); const l = await copy.loadCopy(K);
console.error = origErr;
ok(l === null, 'a broken database never throws');

// The copy reaches the pages (Dec 17 2026). Next bundles instrumentation.js and each page separately, each with its own copy of lib/google.js:
// the backup set at start-up in one copy must still be used by a read in another. Two module instances stand in for the two bundles; Google
// is faked: a token, then 429 for every sheet read. Needs `source scripts/ops-test/env.sh` (the service account settings).
if (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_CLIENT_EMAIL || process.env.SHEETS_BASE) {
  const realFetch = globalThis.fetch; let sheetCalls = 0;
  globalThis.fetch = async (u, o) => /token/.test(String(u)) ? new Response(JSON.stringify({ access_token: 'x', expires_in: 3600 }), { status: 200 })
    : (sheetCalls++, new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 }));
  const boot = await import('../../lib/google.js?bundle=instrumentation'), page = await import('../../lib/google.js?bundle=page');
  ok(boot !== page, 'two separate copies of lib/google.js, as Next makes them');
  const kept = [['name', 'email'], ['Floss Harry', 'floss@example.com']];
  boot.setReadBackup({ load: async () => kept, save: async () => {} });
  const t0 = Date.now(), got = await page.readRange('SHEET', "'Team'!A1:Z300").catch(e => e);
  ok(Array.isArray(got) && got[1][0] === 'Floss Harry', 'a refused read on a page uses the copy set at start-up');
  ok(Date.now() - t0 < 1500 && sheetCalls === 1, 'straight away: one call to Google, no waiting through the retries');
  globalThis.fetch = realFetch;
} else console.log('skip - the start-up copy check (source scripts/ops-test/env.sh first)');
console.log('ALL PASSED');
