// The dashboard's lasting copy of sheet reads (Dec 2026). Google allows about 60 sheet reads a minute for the dashboard, its ~30
// scheduled jobs and the website together. When a read is refused for being over that, lib/google.js shows the last good copy instead
// of making the page wait; this keeps that copy in the dashboard's database (the same Neon database as tasks), so every server has it,
// not only the one that made the read. Display reads only: saves always read fresh. Nothing here ever stops a page: failures are ignored.
import { neon } from '@neondatabase/serverless';

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sqlFn = null, testSql = null;
const sql = () => testSql || (sqlFn ||= neon(url()));
export const sheetCopyAvailable = () => !!(testSql || url());
export const _setSql = f => { testSql = f; ready = null; }; // tests: an in-memory Postgres (scripts/ops-test/sheetcopy.mjs)

let ready = null;
function ensure() {
  return (ready ||= sql()`CREATE TABLE IF NOT EXISTS ops_sheet_copies (
      url text PRIMARY KEY, sheet_values jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now()
    )`.catch(e => { ready = null; throw e; }));
}

// The values of one read, kept for the next time Google says no
export async function saveCopy(key, values) {
  if (!sheetCopyAvailable() || !Array.isArray(values)) return;
  try {
    await ensure();
    await sql()`INSERT INTO ops_sheet_copies (url, sheet_values, saved_at) VALUES (${key}, ${JSON.stringify(values)}::jsonb, now())
      ON CONFLICT (url) DO UPDATE SET sheet_values = EXCLUDED.sheet_values, saved_at = now()`;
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
