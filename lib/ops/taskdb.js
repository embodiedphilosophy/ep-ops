// Tasks in the dashboard's own Postgres database (Neon, through the Vercel Marketplace). Same functions and
// same task shape as ./motion.js, so everything that reads or writes tasks works unchanged; ./taskstore.js
// picks this store once DATABASE_URL is set.
//
// The conventions kept in the description carry over as they are: [ep:…] event tags, [blocked:Name],
// [auto:date:rule]. Owners are labels (a person's name or a role), as in Motion.
import { neon } from '@neondatabase/serverless';
import { repeatOf, seriesTag, nextDue } from './repeat.js';
import { todayET } from '../events.js';

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sqlFn = null;
// Tests only, inert unless set: TASKS_TEST_DB=pglite keeps tasks in an in-process Postgres (as ADS_TEST_DB does for Ads), held on
// globalThis so every Next bundle shares it. Neon is never used with it set.
const pgTest = () => process.env.TASKS_TEST_DB === 'pglite';
function pgliteSql() {
  const h = (globalThis.__tasksPglite ||= {}), pkg = '@electric-sql/pglite';
  return (strings, ...vals) => (h.db ||= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pkg).then(({ PGlite }) => new PGlite()))
    .then(db => db.sql(strings, ...vals)).then(r => r.rows);
}
export const taskTestDb = pgTest;
const sql = () => {
  if (pgTest()) return (sqlFn ||= pgliteSql());
  if (!url()) throw new Error('DATABASE_URL is not set');
  return (sqlFn ||= neon(url()));
};

// Tables are made on first use, so a fresh database needs no setup step
let ready = null;
function ensure() {
  return (ready ||= (async () => {
    const q = sql();
    await q`CREATE TABLE IF NOT EXISTS ops_tasks (
      id text PRIMARY KEY,
      name text NOT NULL,
      description text NOT NULL DEFAULT '',
      due date,
      labels text[] NOT NULL DEFAULT '{}',
      completed boolean NOT NULL DEFAULT false,
      completed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      created_by text NOT NULL DEFAULT '',
      motion_id text UNIQUE
    )`;
    await q`CREATE INDEX IF NOT EXISTS ops_tasks_open ON ops_tasks (completed, due)`;
    await q`CREATE TABLE IF NOT EXISTS ops_task_comments (
      id bigserial PRIMARY KEY,
      task_id text NOT NULL REFERENCES ops_tasks(id) ON DELETE CASCADE,
      content text NOT NULL,
      at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`CREATE INDEX IF NOT EXISTS ops_task_comments_task ON ops_task_comments (task_id, at)`;
  })().catch(e => { ready = null; throw e; }));
}

const iso = d => d ? (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10) : '';
const shape = r => ({
  id: r.id, name: r.name, description: r.description || '', due: iso(r.due), completed: !!r.completed,
  labels: [...(r.labels || []), ...((r.name || '').match(/^\[([^\]]+)\]/) ? [r.name.match(/^\[([^\]]+)\]/)[1]] : [])].filter(Boolean),
  blockedOn: ((r.description || '').match(/\[blocked:([^\]]+)\]/) || [])[1] || '',
  auto: ((r.description || '').match(/\[auto:(\d{4}-\d{2}-\d{2})/) || [])[1] || '',
  repeat: repeatOf(r.description)?.how || '',
  repeatUntil: repeatOf(r.description)?.until || '',
  createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  // '' = made by the daily sync from Task Templates; a name = added by hand; 'Motion import' = copied from Motion
  createdBy: r.created_by ?? '',
  completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : '',
});

// Open tasks, plus anything finished in the last 60 days (Recently done, undo, the readiness counts).
// A short cache keeps one page render from asking the database the same thing several times.
// Kept to a few seconds: each server copy has its own, so a longer one showed a just-ticked task as open on the next page.
let cache = { at: 0, tasks: [] };
export async function listTasks({ fresh = false } = {}) {
  if (!fresh && Date.now() - cache.at < 3_000) return cache.tasks;
  await ensure();
  const rows = await sql()`SELECT * FROM ops_tasks WHERE NOT completed OR completed_at > now() - interval '60 days' ORDER BY due NULLS LAST, created_at`;
  cache = { at: Date.now(), tasks: rows.map(shape) };
  return cache.tasks;
}

const newId = () => 't_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);

export async function createTask({ name, due, labels, description, createdBy = '', motionId = null, completed = false }) {
  await ensure();
  cache.at = 0;
  const id = newId();
  const [r] = await sql()`INSERT INTO ops_tasks (id, name, description, due, labels, completed, completed_at, created_by, motion_id)
    VALUES (${id}, ${name}, ${description || ''}, ${due || null}, ${labels || []}, ${completed}, ${completed ? new Date().toISOString() : null}, ${createdBy}, ${motionId})
    ON CONFLICT (motion_id) DO NOTHING RETURNING *`;
  return r ? shape(r) : null;
}

export async function completeTask(id) {
  await ensure();
  cache.at = 0;
  const [r] = await sql()`UPDATE ops_tasks SET completed = true, completed_at = now(), updated_at = now() WHERE id = ${id} AND NOT completed RETURNING *`;
  if (r) await repeatNext(r).catch(e => console.error('Next repeat not made', e.message));
  return { ok: true };
}

// A repeating task that is ticked off makes the next one in its series (lib/ops/repeat.js), unless one is already open
// or the task was retired (superseded). The next one keeps the name, owner and note, without the old block or auto-done tags.
const seriesLike = rep => `%${seriesTag(rep.how, rep.series)}%`;
async function repeatNext(r) {
  const rep = repeatOf(r.description);
  // A series with an end date was made whole when it was added: nothing to make here
  if (!rep || rep.until || / \(superseded\)$/.test(r.name || '')) return;
  const [open] = await sql()`SELECT id FROM ops_tasks WHERE NOT completed AND id <> ${r.id} AND description LIKE ${seriesLike(rep)} LIMIT 1`;
  if (open) return;
  const today = todayET();
  const due = nextDue(iso(r.due) || today, rep.how, today);
  if (!due) return;
  const description = String(r.description || '').replace(/\s*\[blocked:[^\]]+\]/g, '').replace(/\s*\[auto:[^\]]+\]/g, '');
  await createTask({ name: r.name, due, labels: r.labels || [], description, createdBy: r.created_by || '' });
}

export async function reopenTask(id) {
  await ensure();
  cache.at = 0;
  const q = sql();
  const [r] = await q`SELECT * FROM ops_tasks WHERE id = ${id}`;
  await q`UPDATE ops_tasks SET completed = false, completed_at = NULL, updated_at = now() WHERE id = ${id}`;
  // Undoing a repeating task takes back the next one it made (still open, made after it was ticked off)
  const rep = r?.completed && repeatOf(r.description);
  if (rep && !rep.until && r.completed_at) await q`DELETE FROM ops_tasks WHERE NOT completed AND id <> ${id} AND description LIKE ${seriesLike(rep)} AND created_at >= ${r.completed_at}`;
  return { ok: true };
}

// Change a task's name, labels, description or due date (only the fields given)
export async function updateTask(id, { name, labels, description, due } = {}) {
  await ensure();
  cache.at = 0;
  const q = sql();
  if (name !== undefined) await q`UPDATE ops_tasks SET name = ${name}, updated_at = now() WHERE id = ${id}`;
  if (labels !== undefined) await q`UPDATE ops_tasks SET labels = ${labels}, updated_at = now() WHERE id = ${id}`;
  if (description !== undefined) await q`UPDATE ops_tasks SET description = ${description}, updated_at = now() WHERE id = ${id}`;
  if (due) await q`UPDATE ops_tasks SET due = ${due}, updated_at = now() WHERE id = ${id}`;
  return { ok: true };
}

// A task that a newer assignment has replaced: renamed and closed, so it drops off everyone's lists
export async function retireTask(id, name) {
  await updateTask(id, { name: `${name.replace(/ \(superseded\)$/, '')} (superseded)` });
  return completeTask(id);
}

// Delete a task. One the daily sync made from a workflow ([ep:…] tag) is retired instead (closed as superseded), because
// a deleted one would simply be made again the next morning; to stop it for good, change the workflow.
export async function deleteTask(id) {
  await ensure();
  cache.at = 0;
  const [r] = await sql()`SELECT id, name, description FROM ops_tasks WHERE id = ${id}`;
  if (!r) return { ok: true, gone: true };
  if (/\[ep:[^\]]+\]/.test(r.description || '')) { await retireTask(id, r.name); return { ok: true, retired: true }; }
  await sql()`DELETE FROM ops_tasks WHERE id = ${id}`;
  return { ok: true };
}

export async function addComment(taskId, content, at = null) {
  await ensure();
  if (at) await sql()`INSERT INTO ops_task_comments (task_id, content, at) VALUES (${taskId}, ${content}, ${at})`;
  else await sql()`INSERT INTO ops_task_comments (task_id, content) VALUES (${taskId}, ${content})`;
  return { ok: true };
}
export async function listComments(taskId) {
  await ensure();
  const rows = await sql()`SELECT id, content, at FROM ops_task_comments WHERE task_id = ${taskId} ORDER BY at`;
  return rows.map(c => ({ id: String(c.id), content: c.content, at: new Date(c.at).toISOString() }));
}

// Motion ids already copied, so the one-time import can run again safely
export async function importedMotionIds() {
  await ensure();
  const rows = await sql()`SELECT motion_id FROM ops_tasks WHERE motion_id IS NOT NULL`;
  return new Set(rows.map(r => r.motion_id));
}
