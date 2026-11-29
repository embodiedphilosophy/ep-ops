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

async function door() {
  if (process.env.ADS_TEST_DB === 'pglite') { const h = held(); return (h.adapter ||= pglite()); }
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  if (!url) throw new Error('The database isn’t connected (DATABASE_URL is not set).');
  neonFn ||= neon(url);
  return { query: (text, params) => neonFn.query(text, params) };
}

export async function adsQuery(text, params = []) {
  return (await door()).query(text, params);
}

// Why the dashboard's database couldn't be used, in words staff can pass on. Takes what a query threw; keeps the first part of it with any key, password or address taken out.
export function dbReason(e) {
  const raw = String(e?.message || e || ''), t = raw.toLowerCase();
  const clean = raw.replace(/postgres(ql)?:\/\/\S+/gi, '(database address)').replace(/https?:\/\/\S+/g, '(address)').replace(/\b[A-Za-z0-9_\-]{24,}\b/g, '(code)').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (/database_url is not set|isn.t connected/.test(t)) return 'its address (DATABASE_URL) is not set on this site';
  if (/password authentication|authentication failed|role .* does not exist|invalid (password|credentials)/.test(t)) return `the database turned the login down: the password may have been changed (${clean})`;
  if (/quota|exceeded|compute time|data transfer|limit reached|payment|billing|suspend|disabled|project.*(paused|inactive)/.test(t)) return `the database host says a limit was reached or the project is paused (${clean})`;
  if (/timeout|timed out|etimedout|econnreset|econnrefused|fetch failed|enotfound/.test(t)) return `the database didn’t answer in time (${clean})`;
  if (/too many connections|connection limit/.test(t)) return `the database has too many connections open (${clean})`;
  return clean ? `the database answered with a problem (${clean})` : 'the database gave no reason';
}
