// The leave log: decisions, issues and things waiting for Jake, kept on a "Leave Log" tab of EP-Programming-Calendar (a sheet, like the
// Handbook, so every change goes through store.js and the Change Log; the Neon database is for tasks and the time clock only).
import { readPlain, addPlain, updatePlain, createTab } from './store';
import { LL_TAB, LL_COLS, KINDS, AREAS, toEntry, mayEdit, mayClose, parseCost } from './leavemath';

// → every entry (light cached read). A tab that isn't there yet is an empty log, never an error.
// A page (not Today: recheck false keeps its reads as they were) checks a "no such tab" answer once with a fresh read: the cache can keep that answer after the first entry makes the tab.
export async function loadLog({ fresh = false, recheck = true } = {}) {
  const read = async light => (await readPlain(LL_TAB, light ? { light: true } : {})).rows.map(r => ({ ...toEntry(r.values), row: r.row })).filter(e => e.id && e.what);
  try { return await read(!fresh); }
  catch (e) { if (fresh || !recheck || !/parse range/i.test(e.message)) return []; try { return await read(false); } catch { return []; } }
}
const clean = (f, lead) => ({ kind: KINDS.includes(f.kind) ? f.kind : 'Issue', what: String(f.what || '').trim().slice(0, 200), detail: String(f.detail || '').trim().slice(0, 2000),
  area: AREAS.includes(f.area) ? f.area : 'Other', who: String(f.who || '').trim().slice(0, 80), when: /^\d{4}-\d{2}-\d{2}$/.test(f.when || '') ? f.when : '',
  ...(lead ? { cost: parseCost(f.cost) ? String(parseCost(f.cost)) : '' } : {}) });

export async function addEntry(f, user, lead, today) {
  const v = { ...clean(f, lead), id: `LL-${Date.now().toString(36)}`, status: 'Open', added_by: user.name, closed_by: '', closed_at: '' };
  v.cost ||= ''; v.when ||= today; v.who ||= user.name;
  const t = await readPlain(LL_TAB).catch(() => null);
  if (!t) await createTab(LL_TAB, LL_COLS, [v], { who: user.name }); else await addPlain(LL_TAB, v, { who: user.name });
  return v;
}
// → { entry } or { error, status }. Editing and closing follow the rules in leavemath.js.
export async function changeEntry(id, action, f, user, lead, before = {}) {
  const t = await readPlain(LL_TAB).catch(() => null), r = t?.rows.find(x => x.values.id === id);
  if (!r) return { error: 'That entry is no longer there.', status: 404 };
  const e = toEntry(r.values), who = { lead, name: user.name };
  let changes;
  if (action === 'edit') { if (!mayEdit(e, who)) return { error: 'Only the interim lead and the directors can edit an entry.', status: 403 }; changes = clean(f, true); changes.when ||= e.when; }
  else {
    if (!mayClose(e, who)) return { error: 'You can close or reopen entries you added or that are yours.', status: 403 };
    const done = action === 'close'; changes = { status: done ? 'Done' : 'Open', closed_by: done ? user.name : '', closed_at: done ? new Date().toISOString() : '' };
  }
  await updatePlain(LL_TAB, r.row, changes, { before, who: user.name });
  return { entry: { ...e, ...changes } };
}
