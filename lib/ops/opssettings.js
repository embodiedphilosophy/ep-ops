// Small on/off settings the dashboard keeps for itself: one tab, "Ops Settings", on the Programming sheet (made on first use). Changes go through the store, so they are logged like any other.
import { readPlain, addPlain, updatePlain, createTab } from './store';

const COLS = ['key', 'value', 'updated_by', 'updated_at'];
let made = false;
const table = async ({ light = true } = {}) => {
  let t = await readPlain('Ops Settings', { light: light && made }).catch(() => null);
  if (!t) { await createTab('Ops Settings', COLS, []); t = await readPlain('Ops Settings'); }
  made = true; return t;
};
// → true / false. Never throws: a sheet that can't be read means the setting is off (nothing changes).
export async function settingOn(key) {
  try { return String((await table()).rows.find(r => r.values.key === key)?.values.value || '').toLowerCase() === 'on'; } catch { return false; }
}
export async function setSetting(key, on, who) {
  const t = await table({ light: false }), r = t.rows.find(x => x.values.key === key), v = { value: on ? 'on' : 'off', updated_by: who, updated_at: new Date().toISOString() };
  if (r) return updatePlain('Ops Settings', r.row, v, { before: { value: r.values.value }, who });
  return addPlain('Ops Settings', { key, ...v }, { who });
}
export const EMAIL_TAGS = 'email_link_tags';
