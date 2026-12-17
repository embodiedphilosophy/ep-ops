import { neon } from '@neondatabase/serverless';
import { blankOffering } from './library';

// Offering records and the access map live in the dashboard's own Postgres database (the same Neon database as
// tasks). Without DATABASE_URL (local tests only) they live in memory, so a test run never touches a real database.
const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sqlFn = null;
const sql = () => (sqlFn ||= neon(url()));
export const persistent = () => !!url();
const mem = (globalThis.__epOfferings ||= { offerings: new Map(), map: new Map(), templates: new Map() });
mem.templates ||= new Map();
mem.moments ||= new Map();

let ready = null;
function ensure() {
  if (!url()) return Promise.resolve();
  return (ready ||= (async () => {
    const q = sql();
    await q`CREATE TABLE IF NOT EXISTS ops_offerings (id text PRIMARY KEY, data jsonb NOT NULL, status text NOT NULL DEFAULT 'draft', updated_at timestamptz NOT NULL DEFAULT now())`;
    await q`CREATE TABLE IF NOT EXISTS ops_program_templates (id text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`;
    await q`CREATE TABLE IF NOT EXISTS ops_moments (sid text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`;
    await q`CREATE TABLE IF NOT EXISTS ops_access_map (circle_id text PRIMARY KEY, kind text NOT NULL DEFAULT 'paywall', title text NOT NULL DEFAULT '', access text NOT NULL DEFAULT '', requires text NOT NULL DEFAULT '', unlock_note text NOT NULL DEFAULT '')`;
  })().catch(e => { ready = null; throw e; }));
}

export async function listOfferings() {
  await ensure();
  const rows = url() ? (await sql()`SELECT data FROM ops_offerings WHERE id <> '__meta' ORDER BY updated_at DESC`).map(r => r.data) : [...mem.offerings.values()].filter(d => d.offering_id !== '__meta');
  return rows.map(d => blankOffering(d));
}
export async function getOffering(id) {
  await ensure();
  const d = url() ? (await sql()`SELECT data FROM ops_offerings WHERE id = ${id}`)[0]?.data : mem.offerings.get(id);
  return d ? blankOffering(d) : null;
}
export async function saveOffering(o) {
  await ensure();
  const data = { ...o, updated_at: new Date().toISOString() };
  if (url()) await sql()`INSERT INTO ops_offerings (id, data, status, updated_at) VALUES (${data.offering_id}, ${JSON.stringify(data)}::jsonb, ${data.status}, now())
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, status = EXCLUDED.status, updated_at = now()`;
  else mem.offerings.set(data.offering_id, data);
  return blankOffering(data);
}

// A program that holds nothing (Program Design › Delete this program): only its entry in Ops
export async function deleteOffering(id) {
  await ensure();
  if (url()) await sql()`DELETE FROM ops_offerings WHERE id = ${id}`; else mem.offerings.delete(id);
}
export async function listAccessMap() {
  await ensure();
  return url() ? await sql()`SELECT circle_id, kind, title, access, requires, unlock_note FROM ops_access_map` : [...mem.map.values()];
}
export async function setAccess({ circle_id, kind = 'paywall', title = '', access = '', requires = '', unlock_note = '' }) {
  await ensure();
  if (url()) await sql()`INSERT INTO ops_access_map (circle_id, kind, title, access, requires, unlock_note) VALUES (${circle_id}, ${kind}, ${title}, ${access}, ${requires}, ${unlock_note})
    ON CONFLICT (circle_id) DO UPDATE SET access = EXCLUDED.access, requires = EXCLUDED.requires, unlock_note = EXCLUDED.unlock_note, title = EXCLUDED.title`;
  else mem.map.set(circle_id, { circle_id, kind, title, access, requires, unlock_note });
}

// Program templates (lib/ops/programtemplates.js): the shape of a program saved once, to start new programs from
export async function listTemplates() {
  await ensure();
  const rows = url() ? (await sql()`SELECT data FROM ops_program_templates ORDER BY lower(data->>'name')`).map(r => r.data) : [...mem.templates.values()].sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}
export async function getTemplate(id) {
  await ensure();
  return url() ? (await sql()`SELECT data FROM ops_program_templates WHERE id = ${id}`)[0]?.data || null : mem.templates.get(id) || null;
}
export async function saveTemplate(t) {
  await ensure();
  const data = { ...t, updated_at: new Date().toISOString() };
  if (url()) await sql()`INSERT INTO ops_program_templates (id, data, updated_at) VALUES (${data.id}, ${JSON.stringify(data)}::jsonb, now())
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
  else mem.templates.set(data.id, data);
  return data;
}
export async function deleteTemplate(id) {
  await ensure();
  if (url()) await sql()`DELETE FROM ops_program_templates WHERE id = ${id}`; else mem.templates.delete(id);
}

// Events attached to a program on purpose (lib/ops/moments.js): Enrollment opens, a launch day, a bonus session
export async function listMoments() {
  await ensure();
  return (url() ? (await sql()`SELECT data FROM ops_moments`).map(r => r.data) : [...mem.moments.values()]).filter(m => !/^(kind|hide|cat|catdef|note|ctype):/.test(String(m.sid)));
}
// Entries hidden from Program Design and Tidy up as "not a program" or "cancelled" (kept in the same table under a hide: key; nothing on the schedule changes)
export async function listHidden() {
  await ensure();
  return url() ? (await sql()`SELECT data FROM ops_moments WHERE sid LIKE 'hide:%'`).map(r => r.data) : [...mem.moments.values()].filter(m => String(m.sid).startsWith('hide:'));
}
export const saveHidden = (key, reason, who, title) => saveMoment({ sid: `hide:${key}`, key, reason, who, title });
export const deleteHidden = key => deleteMoment(`hide:${key}`);
// Event types staff have added beyond the built-in ones, kept in the same table under a kind: key
export async function listMomentKinds() {
  await ensure();
  return (url() ? (await sql()`SELECT data FROM ops_moments WHERE sid LIKE 'kind:%'`).map(r => r.data) : [...mem.moments.values()].filter(m => String(m.sid).startsWith('kind:'))).map(m => [m.id, m.label]);
}
export const saveMomentKind = (id, label, who) => saveMoment({ sid: `kind:${id}`, id, label, who });
export async function saveMoment(m) {
  await ensure();
  const data = { ...m, at: new Date().toISOString() };
  if (url()) await sql()`INSERT INTO ops_moments (sid, data, updated_at) VALUES (${data.sid}, ${JSON.stringify(data)}::jsonb, now())
    ON CONFLICT (sid) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
  else mem.moments.set(data.sid, data);
  return data;
}
export async function deleteMoment(sid) {
  await ensure();
  if (url()) await sql()`DELETE FROM ops_moments WHERE sid = ${sid}`; else mem.moments.delete(sid);
}

// Kinds of session staff added in a program's Curriculum beyond Courses, Lectures, Workshops and Meditations (ctype:<id>, same table)
export async function listCurriculumTypes() {
  await ensure();
  return (url() ? (await sql()`SELECT data FROM ops_moments WHERE sid LIKE 'ctype:%'`).map(r => r.data) : [...mem.moments.values()].filter(m => String(m.sid).startsWith('ctype:'))).map(m => [m.id, m.label]);
}
export const saveCurriculumType = (id, label, who) => saveMoment({ sid: `ctype:${id}`, id, label, who });

// Categories set in Ops (lib/ops/categories.js): a row's category (cat:<row key>) and the categories staff added (catdef:<id>); same table, nothing on the schedule changes
export async function listCategories() {
  await ensure();
  const all = url() ? (await sql()`SELECT data FROM ops_moments WHERE sid LIKE 'cat:%' OR sid LIKE 'catdef:%'`).map(r => r.data) : [...mem.moments.values()].filter(m => /^(cat|catdef):/.test(String(m.sid)));
  return { by: new Map(all.filter(m => String(m.sid).startsWith('cat:')).map(m => [m.key, m.cat])), custom: all.filter(m => String(m.sid).startsWith('catdef:')).map(m => [m.id, m.label]) };
}
export const saveCategory = (key, cat, who) => (cat ? saveMoment({ sid: `cat:${key}`, key, cat, who }) : deleteMoment(`cat:${key}`));
export const saveCategoryDef = (id, label, who) => saveMoment({ sid: `catdef:${id}`, id, label, who });

// A short description staff put under a program's name ("Fall SS Term 2026"): note:<row key>, same table, nothing on the schedule changes
export async function listNotes() {
  await ensure();
  const all = url() ? (await sql()`SELECT data FROM ops_moments WHERE sid LIKE 'note:%'`).map(r => r.data) : [...mem.moments.values()].filter(m => String(m.sid).startsWith('note:'));
  return new Map(all.map(m => [m.key, m.text]));
}
export const saveNote = (key, text, who) => (text ? saveMoment({ sid: `note:${key}`, key, text, who }) : deleteMoment(`note:${key}`));
