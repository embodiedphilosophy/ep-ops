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
console.log('ALL PASSED');
