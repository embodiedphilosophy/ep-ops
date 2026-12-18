// The names of the kinds of program, as staff rename them on Tasks & Workflows (Jake, 18 Dec 2026: "change the title of any of these").
// Kept on their own small tab, WORKFLOW_NAMES (track, name), so Track Defaults (which the website reads) is never touched. A name
// here wins over the built-in ones (lib/ops/workflows.js nameOf). The launch run-ups keep their names in the Playbooks tab's name column.
import { readPlain, updatePlain, addPlain, createTab } from './store';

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
