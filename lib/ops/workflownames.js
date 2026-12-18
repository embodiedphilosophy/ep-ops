// The names of the kinds of program, as staff rename them on Tasks & Workflows (Jake, 18 Dec 2026: "change the title of any of these").
// Kept on their own small tab, WORKFLOW_NAMES (track, name), so Track Defaults (which the website reads) is never touched. A name
// here wins over the built-in ones (lib/ops/workflows.js nameOf). The launch run-ups keep their names in the Playbooks tab's name column.
import { readPlain, updatePlain, addPlain, createTab, ensureColumns } from './store';

export const NAMES_TAB = 'Workflow Names';

// { TRACK: name }; {} when the tab isn't there yet or can't be read (the built-in names then stand)
export async function customNames({ fresh = false } = {}) {
  try {
    const t = await readPlain(NAMES_TAB, { light: !fresh });
    return Object.fromEntries(t.rows.map(r => [String(r.values.track || '').trim().toUpperCase(), String(r.values.name || '').trim()]).filter(([k, v]) => k && v));
  } catch { return {}; }
}

// Rename a kind; an empty name goes back to the built-in one
export async function renameKind(track, name, who) {
  const t = String(track || '').trim().toUpperCase(), n = String(name || '').trim().slice(0, 80);
  let tab;
  try { tab = await readPlain(NAMES_TAB); }
  catch { await createTab(NAMES_TAB, ['track', 'name'], [], { who }); tab = { rows: [] }; }
  const r = tab.rows.find(x => String(x.values.track || '').trim().toUpperCase() === t);
  if (r) return updatePlain(NAMES_TAB, r.row, { name: n }, { before: { name: r.values.name }, who });
  if (n) return addPlain(NAMES_TAB, { track: t, name: n }, { who });
}

// Kinds taken off the Workflows list (a track from the Master Schedule can't be deleted, only hidden: its steps are switched off and it
// leaves the list until shown again). The tab's `hidden` column; → Set of tracks
export async function hiddenKinds({ fresh = false } = {}) {
  try {
    const t = await readPlain(NAMES_TAB, { light: !fresh });
    return new Set(t.rows.filter(r => String(r.values.hidden || '').trim().toUpperCase() === 'TRUE').map(r => String(r.values.track || '').trim().toUpperCase()));
  } catch { return new Set(); }
}
export async function setHidden(track, hidden, who) {
  const t = String(track || '').trim().toUpperCase();
  try { await readPlain(NAMES_TAB); } catch { await createTab(NAMES_TAB, ['track', 'name', 'hidden', 'runup'], [], { who }); }
  await ensureColumns(NAMES_TAB, ['track', 'name', 'hidden', 'runup']);
  const tab = await readPlain(NAMES_TAB);
  const r = tab.rows.find(x => String(x.values.track || '').trim().toUpperCase() === t);
  if (r) return updatePlain(NAMES_TAB, r.row, { hidden: hidden ? 'TRUE' : '' }, { before: { hidden: r.values.hidden || '' }, who });
  if (hidden) return addPlain(NAMES_TAB, { track: t, name: '', hidden: 'TRUE' }, { who });
}

// Which launch run-up (Playbooks tab id) a kind's launches follow, as chosen on Workflows (Dec 18 2026); the `runup` column.
// → { TRACK: 'PB-…' | 'none' }; a kind not listed uses its usual one (lib/ops/workflows.js PLAYBOOK_FOR)
export async function runupChoices({ fresh = false } = {}) {
  try {
    const t = await readPlain(NAMES_TAB, { light: !fresh });
    return Object.fromEntries(t.rows.map(r => [String(r.values.track || '').trim().toUpperCase(), String(r.values.runup || '').trim()]).filter(([k, v]) => k && v));
  } catch { return {}; }
}
export async function setRunup(track, runup, who) {
  const t = String(track || '').trim().toUpperCase();
  try { await readPlain(NAMES_TAB); } catch { await createTab(NAMES_TAB, ['track', 'name', 'hidden', 'runup'], [], { who }); }
  await ensureColumns(NAMES_TAB, ['track', 'name', 'hidden', 'runup']);
  const tab = await readPlain(NAMES_TAB);
  const r = tab.rows.find(x => String(x.values.track || '').trim().toUpperCase() === t);
  if (r) return updatePlain(NAMES_TAB, r.row, { runup }, { before: { runup: r.values.runup || '' }, who });
  return addPlain(NAMES_TAB, { track: t, name: '', runup }, { who });
}
