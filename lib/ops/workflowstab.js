// The Workflows tab on EP-Programming-Calendar: where every kind of program's steps really live (header row 4, steps from row 5).
// Task Templates is NOT a tab to write to: its A2 holds a FILTER over this tab (the Active steps that go to "Dashboard +
// calendar"), so anything written under it blocks the formula and every step vanishes (17 Dec 2026: the Workflows page wrote
// there and Task Templates came up empty). Ops reads and writes steps here; Task Templates follows by itself.
// Program (D), When (I) and Goes to (N) are ARRAYFORMULAs from row 5 and are never written.
import { readRange, writeCells, ensureRows } from '../google';
import { logSettingChange, ConflictError } from './store';

export const TAB = 'Workflows';
const SHEET = () => process.env.CALENDAR_SHEET_ID;
const FIRST = 5, LAST = 400;
// Our field → the tab's column (letter) and header. Only these are ever written.
export const COLS = {
  active: ['A', 'Active'], cadence: ['B', 'Cadence'], track: ['C', 'Track'], phase: ['E', 'Phase'], task: ['F', 'Task'],
  assign_to: ['G', 'Owner (role)'], offset_days: ['H', 'Days from event'], anchor: ['J', 'Anchor'], only_if: ['K', 'Only if event name contains'],
  details: ['L', 'Details'], source: ['M', 'Source'],
  // Days before the session the teacher is first emailed for a Teacher step (Dec 19 2026). Blank = no emails. Its header is written the first time.
  ask_days: ['R', 'Ask teacher (days before)'],
};
const READ = { ...COLS, program: ['D', 'Program'], when: ['I', 'When'], goes_to: ['N', 'Goes to'] };
const idx = l => l.charCodeAt(0) - 65;
// The Ask column is newer than the tab: name it in the header row the first time a step uses it
const askHeader = writes => writes.some(([k]) => k === 'ask_days') ? [{ range: `'${TAB}'!${COLS.ask_days[0]}${FIRST - 1}`, value: COLS.ask_days[1] }] : [];
const yes = v => String(v).trim().toUpperCase() === 'TRUE';

// → { steps: [{ row, active, cadence, track, program, phase, task, assign_to, offset_days, when, anchor, only_if, details, source, goes_to, live }],
//     owners: ['Teacher', 'Course Host', 'Jacob', …] (the tab's Owner options, column P), lastRow }
export async function readWorkflows({ fresh = false } = {}) {
  const vals = await readRange(SHEET(), `'${TAB}'!A${FIRST}:R${LAST}`, { fresh });
  const steps = [];
  let lastRow = FIRST - 1;
  vals.forEach((r, i) => {
    const row = FIRST + i, s = { row };
    for (const [k, [l]] of Object.entries(READ)) s[k] = String(r[idx(l)] ?? '').trim();
    if (!s.task && !s.track) return;
    lastRow = row;
    steps.push({ ...s, active: yes(s.active), track: s.track.toUpperCase(), live: s.goes_to === 'Dashboard + calendar' });
  });
  const owners = vals.map(r => String(r[idx('P')] ?? '').trim()).filter(Boolean);
  return { steps, owners, lastRow };
}

const same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
const shown = v => typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v ?? '');

// changes / before: { field: value } in our names. A step changed by someone else since the editor showed it → ConflictError.
export async function saveStep(row, changes, { before = {}, who = '' } = {}) {
  const { steps } = await readWorkflows({ fresh: true });
  const cur = steps.find(s => s.row === Number(row));
  if (!cur) throw new Error('That step is gone. Refresh to see the list as it is now.');
  const conflicts = Object.keys(before).filter(k => k in COLS && !same(shown(before[k]), shown(cur[k])));
  if (conflicts.length) throw new ConflictError(conflicts.map(k => COLS[k][1]), Object.fromEntries(Object.keys(COLS).map(k => [k, shown(cur[k])])));
  const writes = Object.entries(changes).filter(([k, v]) => k in COLS && !same(shown(v), shown(cur[k])));
  if (!writes.length) return [];
  // typed, as a person would type it: TRUE ticks the Active checkbox, -14 stays a number for the formulas
  await writeCells(SHEET(), [...writes.map(([k, v]) => ({ range: `'${TAB}'!${COLS[k][0]}${row}`, value: shown(v) })), ...askHeader(writes)], { typed: true });
  for (const [k, v] of writes) await logSettingChange(who, TAB, cur.task || `row ${row}`, COLS[k][1], shown(cur[k]), shown(v));
  return writes.map(([k]) => k);
}

// A new step in the first empty row under the last step
export async function addStep(values, { who = '' } = {}) {
  const { lastRow } = await readWorkflows({ fresh: true });
  const row = lastRow + 1;
  await ensureRows(SHEET(), TAB, row);
  const ents = Object.entries(values).filter(([k, v]) => k in COLS && !(k === 'ask_days' && v === ''));
  await writeCells(SHEET(), [...ents.map(([k, v]) => ({ range: `'${TAB}'!${COLS[k][0]}${row}`, value: shown(v) })), ...askHeader(ents)], { typed: true });
  await logSettingChange(who, TAB, `new row ${row}`, '(new step)', '', `${values.track} · ${values.task}`);
  return row;
}

// Take a step off the tab: its cells emptied (Active unticked), so no other row moves under someone who has the tab open
export async function removeStep(row, { before = {}, who = '' } = {}) {
  const { steps } = await readWorkflows({ fresh: true });
  const cur = steps.find(s => s.row === Number(row));
  if (!cur) throw new Error('That step is already gone. Refresh to see the list as it is now.');
  const conflicts = Object.keys(before).filter(k => k in COLS && !same(shown(before[k]), shown(cur[k])));
  if (conflicts.length) throw new ConflictError(conflicts.map(k => COLS[k][1]), Object.fromEntries(Object.keys(COLS).map(k => [k, shown(cur[k])])));
  await writeCells(SHEET(), Object.entries(COLS).map(([k, [l]]) => ({ range: `'${TAB}'!${l}${row}`, value: k === 'active' ? 'FALSE' : '' })), { typed: true });
  await logSettingChange(who, TAB, cur.task, '(step removed)', `${cur.track} · ${cur.task} · ${cur.assign_to} · ${cur.offset_days}`, '');
}
