// Test-only stand-in for @neondatabase/serverless: neon() answers tagged-template queries from an in-process PGlite,
// so lib/ops/taskdb.js runs in plain Node without a real database (scripts/ops-test/task-store.mjs).
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
export const neon = () => async (strings, ...values) => {
  const text = strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ''), '');
  return (await db.query(text, values)).rows;
};
