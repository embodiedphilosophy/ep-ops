// Kinds of program, the programs in each and their sessions, for Tasks & Workflows › All tasks (Jake, 18 Dec 2026: "create a different kind
// of program on the left, and then group the tons of events … into the Program type, so that we can create tasks for the overall program as
// a whole and then specifically for each event within that program").
//
// It is a grouping for tasks only: an event's track on the Master Schedule (and with it the website, reminders and workflow steps) never
// changes here. Kinds are the tracks the calendar uses plus any added here; names come from the Workflow Names tab (lib/ops/workflownames.js,
// where a kind added here is a row whose track starts with K-). Which kind a program sits in, when it isn't its track's, is on the
// TASK GROUPS tab: key (series:<series> for a program of several sessions, event:<id> for a lone session), kind.
// A task for a whole program carries [prog:<series>] in its description; a task for one session keeps its [ep:…] tag.
import { readPlain, updatePlain, addPlain, createTab, removePlain } from './store';
import { NAMES_TAB } from './workflownames';
import { nameOf } from './workflows';

const GROUPS_TAB = 'Task Groups';
const NEW_KIND = /^K-[A-Z0-9]{2,12}$/;

// ---------- pure ----------
const cleanName = s => String(s || '').replace(/\s+/g, ' ').trim();
// A program's name: its program name in Programming; else what its sessions' titles have in common ("The Many Faces of Kālī wk 1",
// "… wk 2" → "The Many Faces of Kālī"), less a trailing number or "wk"/"week"/"session"/"part"; else the first title before ":" or " — "
const NUMBERED = /[\s:—–,-]*(?:\b(?:wk|week|session|part|module|no)\.?\s*)?#?\d+[\s:—–,-]*$/i; // "wk 3", "Session 2", "#4", "2"
const DANGLING = /[\s:—–,-]*(?:\b(?:wk|week|part|module|no)\.?)?[\s:—–,-]*$/i;              // what's left of "wk 1"/"wk 2" once the numbers differ
export function programName(evs) {
  const named = cleanName(evs.find(e => e.program_name)?.program_name);
  if (named) return named;
  const titles = evs.map(e => cleanName(e.title)).filter(Boolean);
  if (titles.length > 1) {
    const words = titles.map(t => t.split(' '));
    let n = 0;
    while (words.every(w => n < w.length && w[n] === words[0][n])) n++;
    const common = words[0].slice(0, n).join(' ').replace(DANGLING, '').trim();
    if (common.split(' ').length >= 2 || (common && titles.every(t => t.startsWith(common + ':')))) return common;
  }
  return cleanName(String(titles[0] || '').split(/:\s| — /)[0].replace(NUMBERED, '')) || titles[0] || '';
}
export const eventKey = ev => `event:${ev.sched_id || ev.id}`;
export const programKey = ev => ev.series ? `series:${ev.series}` : eventKey(ev);
export const progTag = series => `[prog:${series}]`;
export const progOf = desc => (String(desc || '').match(/\[prog:([^\]]+)\]/) || [])[1] || '';

// The kind an event sits in: its program's, if moved; then its own, if moved; else its track
export const kindOfEvent = (ev, assign = {}) => assign[programKey(ev)] || assign[eventKey(ev)] || String(ev.track || '').toUpperCase();

// Programs from calendar events: [{ key, series, name, kind, sessions: [ev…], first, last }], sessions in date order.
// A session with no series is a program of one.
export function programsOf(evs, assign = {}) {
  const by = new Map();
  for (const ev of [...evs].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = programKey(ev);
    if (!by.has(key)) by.set(key, { key, series: ev.series || '', sessions: [] });
    by.get(key).sessions.push(ev);
  }
  return [...by.values()].map(p => ({ ...p, name: p.series ? programName(p.sessions) : p.sessions[0].title, kind: kindOfEvent(p.sessions[0], assign),
    first: p.sessions[0].date, last: p.sessions.at(-1).date }));
}

// The kind a task belongs to: a program task's program, a session task's session, else none
export function taskKind(t, { byId, bySeries, assign }) {
  const series = progOf(t.description);
  if (series && bySeries[series]) return kindOfEvent(bySeries[series], assign);
  const id = (String(t.description || '').match(/\[ep:([^:\]]+):/) || [])[1];
  return id && byId[id] ? kindOfEvent(byId[id], assign) : 'none';
}

// Every kind: the calendar's tracks, then kinds added here. names: Workflow Names ({ TRACK: name })
export function kindList(cal, names = {}) {
  const tracks = [...new Set(cal.map(e => String(e.track || '').toUpperCase()).filter(Boolean))];
  const added = Object.keys(names).filter(k => NEW_KIND.test(k) && !tracks.includes(k));
  // Track Defaults' program name, for a track with no built-in name
  const defaults = Object.fromEntries(cal.filter(e => e.program).map(e => [String(e.track).toUpperCase(), e.program]));
  return [...tracks.map(k => ({ key: k, name: nameOf(k, defaults, names), added: false })), ...added.map(k => ({ key: k, name: names[k], added: true }))];
}

// A new kind's code from its name: K- and up to 8 letters, made unique
export function newKindCode(name, taken = []) {
  const base = 'K-' + (cleanName(name).normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 6) || 'KIND');
  let code = base.length < 4 ? `${base}X` : base, i = 2;
  while (taken.includes(code)) code = `${base}${i++}`.slice(0, 14);
  return code;
}

// ---------- the sheet ----------
// { key: kind } from the Task Groups tab; {} when it isn't there yet
export async function readAssign({ fresh = false } = {}) {
  try {
    const t = await readPlain(GROUPS_TAB, { light: !fresh });
    return Object.fromEntries(t.rows.map(r => [String(r.values.key || '').trim(), String(r.values.kind || '').trim().toUpperCase()]).filter(([k, v]) => k && v));
  } catch { return {}; }
}

// Put a program (or lone session) in a kind; kind = '' puts it back in its track's
export async function assignProgram(key, kind, who) {
  let tab;
  try { tab = await readPlain(GROUPS_TAB); }
  catch { await createTab(GROUPS_TAB, ['key', 'kind'], [], { who }); tab = { rows: [] }; }
  const r = tab.rows.find(x => String(x.values.key || '').trim() === key);
  if (r) return updatePlain(GROUPS_TAB, r.row, { kind }, { before: { kind: r.values.kind }, who });
  if (kind) return addPlain(GROUPS_TAB, { key, kind }, { who });
}

// Add a kind (a row on Workflow Names); returns its code
export async function addKind(name, taken, who) {
  const code = newKindCode(name, taken);
  try { await readPlain(NAMES_TAB); } catch { await createTab(NAMES_TAB, ['track', 'name'], [], { who }); }
  await addPlain(NAMES_TAB, { track: code, name: cleanName(name) }, { who });
  return code;
}

// Delete a kind added here: its name row goes, and its programs go back to their own track's kind (their tasks stay). Only kinds
// added here (K-…): the others are the Master Schedule's tracks. → how many programs went back
export async function deleteKind(code, who) {
  if (!NEW_KIND.test(code)) throw new Error('Only kinds added here can be deleted');
  let moved = 0;
  try {
    for (const r of (await readPlain(GROUPS_TAB)).rows.filter(x => String(x.values.kind || '').trim().toUpperCase() === code)) {
      await removePlain(GROUPS_TAB, r.row, { before: { kind: r.values.kind }, who }); moved++;
    }
  } catch (e) { if (!/Unable to parse range|no tab/i.test(e.message)) throw e; }
  const names = await readPlain(NAMES_TAB);
  for (const r of names.rows.filter(x => String(x.values.track || '').trim().toUpperCase() === code)) await removePlain(NAMES_TAB, r.row, { before: { track: r.values.track }, who });
  return moved;
}
