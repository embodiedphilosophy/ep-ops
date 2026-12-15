// Errors & Fixes: anyone on the team reports something that isn't working; it lands on the fixer's task list with a link to the fix page,
// which holds the prompt for Claude and the right links. Kept on a "Fixes Log" tab of EP-Programming-Calendar (a sheet, like the Leave log,
// so every change goes through store.js and the Change Log). The task itself lives where every task does (taskstore.js).
import { readPlain, addPlain, updatePlain, createTab } from './store';
import { createTask, completeTask, reopenTask } from './taskstore';
import { loadTeam } from '../calendar';
import { getAway } from './away';
import { mirrorFix } from './fixsheet';
import { FX_TAB, FX_COLS, ACTIONS, toFix, cleanReport, fixerFor, dueFor, taskFor, mayDo, isOpenFix, isClosedFix } from './fixmath';

const ORIGIN = () => process.env.OPS_ORIGIN || 'https://ops.embodiedphilosophy.com';

// → every report (light cached read), newest first. A tab that isn't there yet is an empty log, never an error.
// A page (not the sidebar count) checks a "no such tab" answer once with a fresh read: the cache can keep that answer after the first report makes the tab.
export async function loadFixes({ fresh = false, recheck = true } = {}) {
  const read = async light => (await readPlain(FX_TAB, light ? { light: true } : {})).rows.map(r => ({ ...toFix(r.values), row: r.row })).filter(f => f.id && f.title)
    .sort((a, b) => String(b.reported_at).localeCompare(String(a.reported_at)));
  try { return await read(!fresh); }
  catch (e) { if (fresh || !recheck || !/parse range/i.test(e.message)) return []; try { return await read(false); } catch { return []; } }
}
export const openFixCount = async () => (await loadFixes({ recheck: false })).filter(isOpenFix).length;

// A new report → { fix, task } (task false when the task couldn't be made: the report is saved either way)
export async function reportFix(f, user, today) {
  const [away, team] = await Promise.all([getAway(today), loadTeam().catch(() => [])]);
  const v = { ...cleanReport(f), source: '', id: `FX-${Date.now().toString(36)}`, reported_by: user.name, reported_at: new Date().toISOString(), status: 'New',
    fixer: fixerFor(away, team), task_id: '', notes: '', link: '', fixed_by: '', fixed_at: '' };
  let task = false;
  try {
    const t = await createTask({ ...taskFor(v, ORIGIN()), due: dueFor(v.urgency, today), labels: [v.fixer], createdBy: `Errors & Fixes (${user.name})` });
    if (t?.id) { v.task_id = t.id; task = true; }
  } catch (e) { console.error(`Fix task not made for ${v.id}`, e.message); }
  const t = await readPlain(FX_TAB).catch(() => null);
  if (!t) await createTab(FX_TAB, FX_COLS, [v], { who: user.name }); else await addPlain(FX_TAB, v, { who: user.name });
  await mirrorFix(v); // a row on the feedback sheet too, so the sheet is the whole log (never fails the report)
  return { fix: v, task };
}

// start | fixed | jake | withdraw | reopen, or note (the fixer's notes and link alone) → { fix } or { error, status }
export async function changeFix(id, action, f, user, lead, before = {}) {
  const t = await readPlain(FX_TAB).catch(() => null), r = t?.rows.find(x => x.values.id === id);
  if (!r) return { error: 'That report is no longer there.', status: 404 };
  const fix = toFix(r.values), who = { lead, name: user.name };
  if (action !== 'note' && !ACTIONS[action]) return { error: 'Unknown request.', status: 400 };
  if (!mayDo(fix, action === 'note' ? 'edit' : action, who)) return { error: 'Only the person fixing it, or a director, can change this.', status: 403 };
  const changes = {};
  if (f.notes !== undefined) changes.notes = String(f.notes || '').trim().slice(0, 2000);
  if (f.link !== undefined) changes.link = toFix({ link: f.link }).link;
  if (action === 'fixed' && !(changes.notes ?? fix.notes)) return { error: 'Say in a line what was wrong and what you did, so the log makes sense later.', status: 400 };
  if (action !== 'note') {
    changes.status = ACTIONS[action];
    const closing = isClosedFix({ status: changes.status });
    changes.fixed_by = closing ? user.name : ''; changes.fixed_at = closing ? new Date().toISOString() : '';
  }
  await updatePlain(FX_TAB, r.row, changes, { before, who: user.name });
  // The task follows: done once it's fixed, not needed or handed to Jake; back on the list when reopened
  if (fix.task_id && changes.status) {
    const off = changes.status !== 'New' && changes.status !== 'Working on it';
    try { await (off ? completeTask(fix.task_id) : isOpenFix(fix) ? null : reopenTask(fix.task_id)); } catch (e) { console.error('Fix task not updated', e.message); }
  }
  await mirrorFix({ ...fix, ...changes }); // the feedback sheet follows (never fails the save)
  return { fix: { ...fix, ...changes } };
}
