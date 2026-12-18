// The onboarding words as saved: the "Onboarding Copy" tab (key, text, updated_by, updated_at) over the defaults in
// teachcopy-defaults.js. Edited in Ops → Teacher Outreach / People → Onboarding; every save goes through store.js (Change Log).
// A key written `welcome_title@sadhana` is that program's own wording (teachcopy-defaults.js → scopeOf); a plain key is for everyone.
import { readPlain, addPlain, updatePlain, createTab } from './ops/store';
import { COPY, DEFAULTS, copyFor } from './teachcopy-defaults';

export const COPY_TAB = 'Onboarding Copy';
const COLS = ['key', 'text', 'updated_by', 'updated_at'];
const SCOPE = /^[a-z0-9-]{1,60}$/;
const split = k => { const [key, scope = ''] = String(k || '').split('@'); return { key, scope }; };

// → { copy: { key: text } with every key present, by: { scope: { key: text } } (only what a program changes) }
export async function loadAllCopy({ light = true } = {}) {
  const rows = await readPlain(COPY_TAB, { light }).then(t => t.rows).catch(() => []);
  const copy = { ...DEFAULTS }, by = {};
  for (const r of rows) {
    const { key, scope } = split(r.values.key), text = String(r.values.text ?? '');
    if (DEFAULTS[key] === undefined || !text.trim()) continue;
    if (!scope) copy[key] = text;
    else if (SCOPE.test(scope)) (by[scope] ||= {})[key] = text;
  }
  return { copy, by };
}

// The words for everyone, or with a program's (and an offering's) own on top: scope is one key or a list, widest first
export async function loadCopy({ light = true, scope = '' } = {}) {
  const { copy, by } = await loadAllCopy({ light });
  return copyFor(copy, by, scope);
}

// Save one key, for everyone or for one program. For everyone, a blank text (or the default itself) brings the default back;
// for a program, a blank text drops its own wording so it follows the general one again.
export async function saveCopy(key, text, who, scope = '') {
  if (!COPY.some(c => c[0] === key)) throw new Error('Not a part of onboarding that can be edited');
  if (scope && !SCOPE.test(scope)) throw new Error('Not a program onboarding knows');
  const v = String(text ?? '').replace(/\r/g, '').trim().slice(0, 2000), id = scope ? `${key}@${scope}` : key;
  let t = await readPlain(COPY_TAB).catch(() => null);
  if (!t) { await createTab(COPY_TAB, COLS, [], { who }); t = await readPlain(COPY_TAB); }
  const row = t.rows.find(r => r.values.key === id), keep = scope ? v : v && v !== DEFAULTS[key] ? v : '';
  const values = { text: keep, updated_by: who, updated_at: new Date().toISOString() };
  if (row) await updatePlain(COPY_TAB, row.row, values, { who });
  else if (keep) await addPlain(COPY_TAB, { key: id, ...values }, { who });
  return scope ? keep : keep || DEFAULTS[key];
}
