// Stotra posts (Dec 16 2026): one verse from Song of Sādhana, EP Press's chantbook (data/song-of-sadhana.json, taken from the published
// PDF). The book prints IAST and translation only, so each verse's Devanāgarī was converted from its IAST letter by letter. A director
// checks every verse in Ops (Devanāgarī corrected if needed, or the verse set aside if the book was misread) before it can be posted.
// Checks live in the Social Engine's "Verse Checks" tab; the book's own text is never changed. The Sādhaka's Sourcebook's verses (Dec 17
// 2026, lib/ops/sourcebook.js, ids sb-…) are checked the same way, in the same tab.
import { readPlain, addPlain, updatePlain, createTab } from './store';
import { fold } from './translations';
import { readSourcebook, sourcebookVerse } from './sourcebook';

export const CHECKS_TAB = 'Verse Checks';
export const CHECKS_HEAD = ['verse_id', 'status', 'devanagari', 'checked_by', 'checked_at', 'note'];
const SHEET = { sheet: 'social' };

export async function readBook() {
  const fs = await import('node:fs/promises'), path = await import('node:path');
  return JSON.parse(await fs.readFile(path.join(process.cwd(), 'data/song-of-sadhana.json'), 'utf8'));
}

export async function readChecks({ fresh = false } = {}) {
  const t = await readPlain(CHECKS_TAB, fresh ? SHEET : { ...SHEET, light: true }).catch(() => null);
  return t ? Object.fromEntries(t.rows.map(r => [r.values.verse_id, { ...r.values, row: r.row }])) : {};
}

// Each verse with its check: { …verse, devanagari (corrected where a director changed it), checked, setAside }
export const merged = (v, c) => ({ ...v, devanagari: c?.devanagari || v.devanagari, checked: c?.status === 'checked', setAside: c?.status === 'set aside', checkedBy: c?.checked_by || '' });

export async function verses() {
  const [book, checks] = await Promise.all([readBook(), readChecks()]);
  return { book, list: book.verses.map(v => merged(v, checks[v.id])) };
}
export async function verseById(id) {
  const { book, list } = await verses();
  return { book, verse: list.find(v => v.id === id) || null };
}

// Search by hymn, words of the IAST or translation, or a verse number; set-aside verses never show
export function searchVerses(list, q) {
  const s = fold(q), n = String(q || '').trim();
  return list.filter(v => !v.setAside && (!s || fold([v.hymn, v.hymn_en, v.iast, v.translation].join(' ')).includes(s) || v.ref === n));
}

// A director's check: 'checked' (with the Devanāgarī as they leave it), 'set aside' (the book was misread here), or 'unchecked'
export async function recordCheck(id, status, { devanagari = '', note = '', who = '' } = {}) {
  const v = id.startsWith('sb-') ? sourcebookVerse(await readSourcebook(), id) : (await readBook()).verses.find(x => x.id === id);
  if (!v) throw new Error(id.startsWith('sb-') ? 'That verse isn’t in the Sādhaka’s Sourcebook' : 'That verse isn’t in Song of Sādhana');
  const values = { verse_id: id, status, devanagari: String(devanagari || '').trim() === v.devanagari ? '' : String(devanagari || '').trim(), checked_by: who, checked_at: new Date().toISOString().slice(0, 16).replace('T', ' '), note: String(note || '').slice(0, 300) };
  // The tab is made the first time a verse is checked
  const tab = await readPlain(CHECKS_TAB, SHEET).catch(() => null);
  if (!tab) { await createTab(CHECKS_TAB, CHECKS_HEAD, [values], { who, ...SHEET }); return merged(v, values); }
  const cur = tab.rows.find(r => r.values.verse_id === id);
  if (cur) await updatePlain(CHECKS_TAB, cur.row, values, { before: { status: cur.values.status }, who, ...SHEET });
  else await addPlain(CHECKS_TAB, values, { who, ...SHEET });
  return merged(v, { ...values, devanagari: values.devanagari });
}
