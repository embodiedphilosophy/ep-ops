// "Jake is away": who is away, until when, who covers, and the emergency rule (Settings → Team and roles → Away), and the standing duties
// Matt and the directors check each week. Two small tabs on EP-Programming-Calendar, written through store.js (Change Log), read with light
// cached reads so Today doesn't grow. The duties tab is made, with its starting rows, the first time it is needed.
import { readPlain, addPlain, updatePlain, createTab } from './store';
import { awayState, weekDuties, DUTY_COLS, DUTY_SEED } from './awaymath';

export const AWAY_TAB = 'Away';
export const AWAY_COLS = ['active', 'who', 'from', 'until', 'possibly_until', 'covering', 'rule', 'updated_by', 'updated_at'];
export const DUTIES_TAB = 'Standing Duties';
// → the away state (see awaymath.js). Never throws: a tab that isn't there yet means nobody is away.
export async function getAway(today) {
  try { const t = await readPlain(AWAY_TAB, { light: true }); return awayState(t.rows[0]?.values, today); } catch { return awayState(null, today); }
}
export async function saveAway(f, who) {
  const v = { active: f.active ? 'TRUE' : 'FALSE', who: String(f.who || '').trim().slice(0, 60), from: String(f.from || ''), until: String(f.until || ''), possibly_until: String(f.possibly_until || ''),
    covering: String(f.covering || '').trim().slice(0, 60), rule: String(f.rule || '').trim().slice(0, 1200), updated_by: who, updated_at: new Date().toISOString() };
  const t = await readPlain(AWAY_TAB).catch(() => null);
  if (!t) { await createTab(AWAY_TAB, AWAY_COLS, [v], { who }); return; }
  const r = t.rows[0];
  if (!r) return addPlain(AWAY_TAB, v, { who });
  return updatePlain(AWAY_TAB, r.row, v, { before: Object.fromEntries(Object.keys(v).map(k => [k, r.values[k] ?? ''])), who });
}
export async function readAwayRow() { try { return (await readPlain(AWAY_TAB, { light: true })).rows[0]?.values || {}; } catch { return {}; } }

export async function loadDuties() {
  try { return (await readPlain(DUTIES_TAB, { light: true })).rows.map(r => r.values); } catch { return null; }   // null: the tab isn't there yet
}
export async function thisWeeksDuties(today) {
  const list = await loadDuties();
  return weekDuties(list || DUTY_SEED, today);
}
