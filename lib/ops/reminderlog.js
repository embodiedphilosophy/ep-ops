// A record of every teacher reminder email (Dec 2026). The daily job and the program page's "Send teachers the link" button write one row
// per address they email, sent or failed, so Teachers › Reminders can say "Sent 9 Dec, 08:00" or "Didn't send" instead of leaving staff
// to guess. Lives in the dashboard's database (the same Neon database as tasks and the time clock). Writing a row never stops an email:
// every caller ignores a failure here.
import { neon } from '@neondatabase/serverless';

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sqlFn = null;
const sql = () => { if (!url()) throw new Error('The database isn’t connected (DATABASE_URL)'); return (sqlFn ||= neon(url())); };
export const reminderLogAvailable = () => !!url();

// The day records begin. A reminder due before this day has no record either way, and is shown as "before records began", not "didn't send".
export const LOG_START = '2026-12-14';

// whenFor()'s words → a short stage name; 'link' is the hand-sent "Send teachers the link"
export const STAGE_OF = { 'in one week': 'week', tomorrow: 'day', today: 'today' };

let ready = null;
function ensure() {
  return (ready ||= (async () => {
    const q = sql();
    await q`CREATE TABLE IF NOT EXISTS ops_teacher_reminders (
      id bigserial PRIMARY KEY, event_id text NOT NULL, session_date text NOT NULL, stage text NOT NULL, send_day text NOT NULL,
      email text NOT NULL, ok boolean NOT NULL DEFAULT true, error text NOT NULL DEFAULT '', sent_by text NOT NULL DEFAULT '',
      sent_at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`CREATE INDEX IF NOT EXISTS ops_teacher_reminders_when ON ops_teacher_reminders (session_date, event_id)`;
  })().catch(e => { ready = null; throw e; }));
}

// One email: { event_id, session_date, stage, send_day, email, ok, error, sent_by }. Never throws.
export async function logReminder(r) {
  if (!reminderLogAvailable()) return;
  try {
    await ensure();
    await sql()`INSERT INTO ops_teacher_reminders (event_id, session_date, stage, send_day, email, ok, error, sent_by)
      VALUES (${String(r.event_id || '')}, ${String(r.session_date || '')}, ${String(r.stage || '')}, ${String(r.send_day || '')}, ${String(r.email || '').toLowerCase()},
        ${r.ok !== false}, ${String(r.error || '').slice(0, 500)}, ${String(r.sent_by || '')})`;
  } catch (e) { console.error('Teacher reminder log:', e.message); }
}

// Every record for sessions dated from..to (YYYY-MM-DD), oldest first
export async function remindersBetween(from, to) {
  if (!reminderLogAvailable()) return null;
  await ensure();
  const rows = await sql()`SELECT event_id, session_date, stage, send_day, email, ok, error, sent_by, sent_at FROM ops_teacher_reminders
    WHERE session_date >= ${from} AND session_date <= ${to} ORDER BY sent_at`;
  return rows.map(r => ({ ...r, sent_at: new Date(r.sent_at).toISOString() }));
}

// Teacher onboarding reminders (Program Design › Step 3): one row per email, so each is sent once. Kept apart from the session reminders above.
let readyOnb = null;
function ensureOnb() {
  return (readyOnb ||= (async () => {
    await sql()`CREATE TABLE IF NOT EXISTS ops_onboard_reminders (
      id bigserial PRIMARY KEY, thread_key text NOT NULL, stage text NOT NULL, email text NOT NULL, send_day text NOT NULL,
      ok boolean NOT NULL DEFAULT true, error text NOT NULL DEFAULT '', sent_at timestamptz NOT NULL DEFAULT now()
    )`;
  })().catch(e => { readyOnb = null; throw e; }));
}
export async function logOnboard(r) {
  await ensureOnb();
  await sql()`INSERT INTO ops_onboard_reminders (thread_key, stage, email, send_day, ok, error)
    VALUES (${r.key}, ${r.stage}, ${String(r.email).toLowerCase()}, ${r.send_day}, ${r.ok !== false}, ${String(r.error || '').slice(0, 500)})`;
}
// What has already gone out for these invitations: a Set of "key|stage|email" (only the ones that sent)
export async function onboardSent(prefix) {
  if (!reminderLogAvailable()) return null;
  await ensureOnb();
  const rows = await sql()`SELECT thread_key, stage, email, send_day FROM ops_onboard_reminders WHERE ok AND thread_key LIKE ${prefix + '%'}`;
  return rows.map(r => ({ key: r.thread_key, stage: r.stage, email: r.email, day: r.send_day }));
}
