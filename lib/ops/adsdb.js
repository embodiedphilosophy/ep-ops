// The database door for Ads: one function, query(text, params) → rows. In production it is Neon (DATABASE_URL, the same database as tasks).
// In tests it is an in-process Postgres (PGlite), so adsstore.js runs the same SQL in both and no test ever touches a real database.
//
// The one test-only switch, inert unless set: ADS_TEST_DB=pglite gives an in-process Postgres (PGlite, a devDependency, loaded by a dynamic import that
// only runs when the switch is set). With it set, Neon is never used, whatever DATABASE_URL says.
import { neon } from '@neondatabase/serverless';

let neonFn = null;
// Tests only: the in-process database is kept on globalThis, because Next builds the pages and the API routes as separate bundles and each would otherwise get its own empty copy
const held = () => (globalThis.__adsPglite ||= { adapter: null });

async function pglite() {
  // A name held in a variable, so the build neither bundles nor traces PGlite (it is a test tool; production never loads it)
  const pkg = '@electric-sql/pglite';
  const { PGlite } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pkg);
  const db = new PGlite();
  return { query: async (text, params) => (await db.query(text, params)).rows };
}

// Tests only: ADS_TEST_DB_FAIL=quota | auth | timeout makes every query throw what the real database says in that case, so a test can prove what the dashboard does when the
// database can't be used. It is read only together with ADS_TEST_DB=pglite, so it can never switch on where Neon is the database (production).
const BROKEN = {
  quota: 'Your account or project has exceeded the quota. Upgrade your plan to increase limits.',
  auth: 'password authentication failed for user "test_user"',
  timeout: 'fetch failed: connect ETIMEDOUT',
};
const brokenWith = () => (process.env.ADS_TEST_DB === 'pglite' ? BROKEN[process.env.ADS_TEST_DB_FAIL] : undefined);

async function door() {
  const broken = brokenWith();
  if (broken) return { query: async () => { throw new Error(broken); } };
  if (process.env.ADS_TEST_DB === 'pglite') { const h = held(); return (h.adapter ||= pglite()); }
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  if (!url) throw new Error('The database isn’t connected (DATABASE_URL is not set).');
  neonFn ||= neon(url);
  return { query: (text, params) => neonFn.query(text, params) };
}

export async function adsQuery(text, params = []) {
  return (await door()).query(text, params);
}

// What went wrong with the database, as [short name, words for staff]. First match wins. The short name is for a subject line; the words say more.
const KINDS = [
  [/database_url is not set|isn.t connected/, 'its address is not set', () => 'its address (DATABASE_URL) is not set on this site'],
  [/password authentication|authentication failed|role .* does not exist|invalid (password|credentials)/, 'the login was turned down', c => `the database turned the login down: the password may have been changed (${c})`],
  [/quota|exceeded|compute time|data transfer|limit reached|payment|billing|suspend|disabled|project.*(paused|inactive)/, 'a limit was reached', c => `the database host says a limit was reached or the project is paused (${c})`],
  [/timeout|timed out|etimedout|econnreset|econnrefused|fetch failed|enotfound/, 'no answer', c => `the database didn’t answer in time (${c})`],
  [/too many connections|connection limit/, 'too many connections', c => `the database has too many connections open (${c})`],
];
const scrubbed = raw => raw.replace(/postgres(ql)?:\/\/\S+/gi, '(database address)').replace(/https?:\/\/\S+/g, '(address)').replace(/\b[A-Za-z0-9_\-]{24,}\b/g, '(code)').replace(/\s+/g, ' ').trim().slice(0, 140);

// Why the dashboard's database couldn't be used, in words staff can pass on. Takes what a query threw; keeps the first part of it with any key, password or address taken out.
export function dbReason(e) {
  const raw = String(e?.message || e || ''), t = raw.toLowerCase(), clean = scrubbed(raw), k = KINDS.find(x => x[0].test(t));
  if (k) return k[2](clean);
  return clean ? `the database answered with a problem (${clean})` : 'the database gave no reason';
}
// The same in two or three words, for a subject line
export const dbShort = e => (KINDS.find(x => x[0].test(String(e?.message || e || '').toLowerCase())) || [0, 0, 0])[1] || 'a problem';

// One cheap question to find out whether the database can be used at all: { ok: true } or { ok: false, reason, short } (words for staff; no key, password or address)
export async function dbProbe() {
  try { await adsQuery('SELECT 1 AS ok'); return { ok: true }; } catch (e) { return { ok: false, reason: dbReason(e), short: dbShort(e) }; }
}
