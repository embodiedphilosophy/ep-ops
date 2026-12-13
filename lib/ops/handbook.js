// The Handbook: markdown pages kept on a "Handbook" tab of EP-Programming-Calendar (slug, title, order, body_md, audience, updated_by,
// updated_at). Reads are light cached reads; saves go through store.js (conflict check, Change Log) and the first save makes the tab.
import { readPlain, addPlain, updatePlain, createTab } from './store';
import { isStaff, isDirectorOrGM } from './nav';
import { HB_TAB, HB_COLS, canRead, toPage, inOrder } from './handbookmath';
import { slugify } from './mdlite';

const who = u => ({ staff: isStaff(u), lead: isDirectorOrGM(u) });
// → the pages this person may read, in reading order. A tab that isn't there yet is an empty handbook, never an error.
export async function loadPages(user, { fresh = false } = {}) {
  try {
    const t = await readPlain(HB_TAB, fresh ? {} : { light: true });
    return inOrder(t.rows.map(r => ({ ...toPage(r.values), row: r.row })).filter(p => p.slug && canRead(p.audience, who(user))));
  } catch { return []; }
}
export const getPage = async (slug, user) => (await loadPages(user)).find(p => p.slug === slug) || null;

// f: { slug, title, order, audience, body_md }, before: { body_md, title, updated_at } as the editor showed them (a change by someone else → ConflictError)
export async function savePage(f, user, before = null) {
  const v = { slug: slugify(f.slug || f.title), title: String(f.title || '').trim().slice(0, 120), order: String(Number(f.order) || 0), audience: ['all', 'staff', 'directors'].includes(f.audience) ? f.audience : 'all',
    body_md: String(f.body_md || '').slice(0, 45000), updated_by: user.name, updated_at: new Date().toISOString() };
  const t = await readPlain(HB_TAB).catch(() => null);
  if (!t) { await createTab(HB_TAB, HB_COLS, [v], { who: user.name }); return v; }
  const r = t.rows.find(x => x.values.slug === v.slug);
  if (!r) { await addPlain(HB_TAB, v, { who: user.name }); return v; }
  await updatePlain(HB_TAB, r.row, v, { before: before ? Object.fromEntries(['body_md', 'title', 'updated_at'].map(k => [k, before[k] ?? ''])) : {}, who: user.name });
  return v;
}
