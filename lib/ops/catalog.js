import { readRange, writeRange, writeCells, addTab, appendRows, ensureCols, colLetter } from '../google';
import { coverOf, label, PROGRAMMES, ACCESS } from './library';

// Publish copies the public fields of an offering to ONE row of the "catalog" tab of the EP Website Google Sheet.
// That tab is the only thing ep-ops shares with the public site (plus the revalidate call below). The site decides how
// it reads the columns; ep-ops writes them by header name and adds a missing header at the end, never reorders or renames.
export const catalogSheetId = () => process.env.WEBSITE_SHEET_ID || '';
export const CATALOG_TAB = process.env.CATALOG_TAB || 'catalog';
export const CATALOG_COLS = ['offering_id', 'status', 'programme', 'card_label', 'kind', 'format', 'depth', 'topics', 'title', 'teachers', 'cover_url', 'price_label', 'checkout_url',
  'access', 'requires', 'unlock_note', 'length', 'next_date', 'next_session', 'ce_hours', 'description', 'included', 'sessions', 'published_at', 'updated_at',
  'promise', 'live_label', 'when_label', 'sort_order', 'pwyc_amounts',
  // the member Library in Circle (Dec 15 2026); the website's /courses leaves out library = only
  'library', 'library_topic', 'library_topic_2', 'library_level', 'library_label', 'library_note', 'library_url', 'library_access', 'library_key', 'circle_space_id'];
// The order of the member Library's topics: one per row of this tab, under a "topic" header
export const TOPICS_TAB = process.env.CATALOG_TOPICS_TAB || 'catalog_topics';

// The public fields of an offering as one catalog row (text cells; lists are one per line, teachers/sessions are JSON)
export function catalogRow(o, status = o.status) {
  return {
    offering_id: o.offering_id, status, programme: o.programme, card_label: o.card_label, kind: o.kind, format: o.format, depth: o.depth,
    topics: o.topics.join(' | '), title: o.title, teachers: JSON.stringify(o.teachers.map(t => ({ name: t.name, role: t.role || '', bio: t.bio || '', photo: t.photo || '' }))),
    cover_url: coverOf(o), price_label: o.price_label, checkout_url: o.checkout_url, access: o.access, requires: o.requires || '', unlock_note: o.unlock_note || '',
    length: o.length, next_date: o.next_date, next_session: o.next_session || '', ce_hours: o.ce_hours, description: o.description,
    included: o.included.filter(l => l.trim()).join('\n'), sessions: JSON.stringify(o.sessions.map(s => ({ date: s.date, title: s.title, time: s.time || '' }))),
    published_at: o.published_at, updated_at: new Date().toISOString(),
    promise: o.promise || '', live_label: o.live_label || '', when_label: o.when_label || '', sort_order: o.sort_order || '', pwyc_amounts: o.pwyc_amounts || '',
    library: o.library || '', library_topic: o.library_topic || '', library_topic_2: o.library_topic_2 || '', library_level: o.library_level || '', library_label: o.library_label || '',
    library_note: o.library_note || '', library_url: o.library_url || '', library_access: o.library_access || '', library_key: o.library_key || '', circle_space_id: o.circle_space_id || '',
  };
}

// Write (or update) the offering's row. Returns { row, created }.
export async function writeCatalog(row) {
  const sheet = catalogSheetId();
  if (!sheet) throw new Error('WEBSITE_SHEET_ID is not set: the catalog tab can’t be found');
  const range = `'${CATALOG_TAB}'!A1:AZ2000`;
  let vals;
  try { vals = await readRange(sheet, range, { fresh: true }); }
  catch (e) {
    // Only a missing tab is made. Anything else (no access, not a Google Sheet, quota) is shown as Google said it.
    if (!/unable to parse range|not found/i.test(e.message)) throw new Error(`Couldn’t read the catalog tab: ${e.message}`);
    await addTab(sheet, CATALOG_TAB); vals = [];
  }
  let head = (vals[0] || []).map(h => String(h).trim());
  // a new tab has 26 columns: make room before writing past Z (the catalog has more than that)
  if (!head.length) { head = [...CATALOG_COLS]; await ensureCols(sheet, CATALOG_TAB, head.length); await writeRange(sheet, `'${CATALOG_TAB}'!A1:${colLetter(head.length - 1)}1`, [head]); }
  const missing = CATALOG_COLS.filter(c => !head.includes(c));
  if (missing.length) { await ensureCols(sheet, CATALOG_TAB, head.length + missing.length); await writeRange(sheet, `'${CATALOG_TAB}'!${colLetter(head.length)}1:${colLetter(head.length + missing.length - 1)}1`, [missing]); head = [...head, ...missing]; }
  const idCol = head.indexOf('offering_id');
  const at = vals.slice(1).findIndex(r => String(r[idCol] ?? '').trim() === row.offering_id);
  const line = head.map(h => row[h] ?? '');
  if (at >= 0) {
    const n = at + 2;
    // keep any extra column the site's owner added: only our own columns are overwritten
    const cur = vals[at + 1] || [];
    await writeRange(sheet, `'${CATALOG_TAB}'!A${n}:${colLetter(head.length - 1)}${n}`, [head.map((h, c) => h in row ? row[h] : (cur[c] ?? ''))]);
    return { row: n, created: false };
  }
  const n = Math.max(vals.length, 1) + 1;
  await appendRows(sheet, `'${CATALOG_TAB}'!A1`, [line]);
  return { row: n, created: true };
}

// Many rows in one go (the Library move): one read, one batch of row writes, new rows appended together
export async function writeCatalogMany(rows) {
  if (!rows.length) return { updated: 0, created: 0 };
  const sheet = catalogSheetId();
  if (!sheet) throw new Error('WEBSITE_SHEET_ID is not set: the catalog tab can’t be found');
  await writeCatalog(rows[0]); // makes the tab and any missing header, the same way a single publish does
  const vals = await readRange(sheet, `'${CATALOG_TAB}'!A1:AZ2000`, { fresh: true });
  const head = (vals[0] || []).map(h => String(h).trim()), idCol = head.indexOf('offering_id');
  const cells = [], fresh = [];
  for (const row of rows.slice(1)) {
    const at = vals.slice(1).findIndex(r => String(r[idCol] ?? '').trim() === row.offering_id);
    if (at < 0) { fresh.push(head.map(h => row[h] ?? '')); continue; }
    const cur = vals[at + 1] || [], n = at + 2;
    cells.push({ range: `'${CATALOG_TAB}'!A${n}:${colLetter(head.length - 1)}${n}`, values: [head.map((h, c) => h in row ? row[h] : (cur[c] ?? ''))] });
  }
  for (let i = 0; i < cells.length; i += 200) await writeCells(sheet, cells.slice(i, i + 200));
  if (fresh.length) await appendRows(sheet, `'${CATALOG_TAB}'!A1`, fresh);
  return { updated: cells.length + 1, created: fresh.length };
}

// The member Library's topic order (the whole list, replaced): the "catalog_topics" tab, made if missing
export async function writeTopicOrder(topics) {
  const sheet = catalogSheetId();
  if (!sheet) throw new Error('WEBSITE_SHEET_ID is not set: the catalog tab can’t be found');
  const range = `'${TOPICS_TAB}'!A1:A200`;
  let had = [];
  try { had = await readRange(sheet, range, { fresh: true }); }
  catch (e) { if (!/unable to parse range|not found/i.test(e.message)) throw new Error(`Couldn’t read the topics tab: ${e.message}`); await addTab(sheet, TOPICS_TAB); }
  const rows = [['topic'], ...topics.map(t => [t])];
  while (rows.length < had.length) rows.push(['']); // clear what was below the new list
  await writeRange(sheet, `'${TOPICS_TAB}'!A1:A${rows.length}`, rows);
}
export async function readTopicOrder() {
  const sheet = catalogSheetId();
  if (!sheet) return [];
  try { return (await readRange(sheet, `'${TOPICS_TAB}'!A2:A200`, { fresh: true })).map(r => String(r[0] || '').trim()).filter(Boolean); } catch { return []; }
}

// Ask the site to refresh its course pages now (its POST /api/revalidate-courses, shared secret). If it can't be
// reached the site still picks the change up on its own within a minute or so; staff are told which happened.
export async function revalidateCourses() {
  const secret = process.env.COURSES_REVALIDATE_SECRET || process.env.REVALIDATE_SECRET;
  if (!secret) return { ok: false, note: 'No shared secret set (COURSES_REVALIDATE_SECRET): the site will pick this up on its own schedule.' };
  const site = (process.env.SITE_URL || 'https://www.embodiedphilosophy.com').replace(/\/$/, '');
  try {
    const r = await fetch(`${site}/api/revalidate-courses`, { method: 'POST', headers: { 'x-revalidate-secret': secret }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    return r.ok ? { ok: true, note: 'The website was asked to refresh. It shows the change within a minute.' } : { ok: false, note: `The website didn’t accept the refresh (${r.status}). It will catch up on its own.` };
  } catch (e) { return { ok: false, note: 'Couldn’t reach the website to refresh it. It will catch up on its own.' }; }
}
export { label, PROGRAMMES, ACCESS };
