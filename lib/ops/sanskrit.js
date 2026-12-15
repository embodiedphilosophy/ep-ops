// The EP Sanskrit library (Dec 15 2026): 254 verse translations and 89 concepts, kept in data/sanskrit-library.json (the readable copy
// is docs/sanskrit-library.md). The verses go into the Social Engine's Quote Library ("Load the Sanskrit library" on Social), where the
// composer, the Sanskrit verse card and the newsletter already read verified quotes, Devanāgarī and translation. The concepts stay in
// the file: the Monday yoga-concept post and "Insert a concept" read them from here.
// Rules kept: words are copied exactly; Devanāgarī that was generated from IAST (41 verses) goes in devanagari_to_check, not devanagari,
// so nothing prints it on a card until someone has checked it and moved it across; a concept's note is a draft and is never inserted.
import LIB from '@/data/sanskrit-library.json';
import { readPlain, ensureColumns, addPlainRows, updatePlainMany } from './store';

const SOC = { sheet: 'social' };
export const ADDED_BY = 'EP Sanskrit library';
export const LIBRARY_DATE = LIB.updated;
export const VERSES = LIB.verses;
export const CONCEPTS = LIB.concepts;
const byId = Object.fromEntries(VERSES.map(v => [v.id, v]));

// One verse as a Quote Library row. The fields kept in step on a later load are all of these except verified, devanagari once someone
// has filled it, and the usage columns.
export const quoteRow = v => ({
  quote_id: v.id, quote: v.iast, author: v.author, work: v.text,
  publication: v.translator === 'Visarga' ? 'Visarga translation' : `Translated by ${v.translator}`,
  location: v.reference, themes: (v.themes || []).join(', '), pillar_fit: 'Sanskrit translation', verified: 'TRUE', added_by: ADDED_BY,
  devanagari: v.devanagari_generated_from_iast ? '' : v.devanagari, translation: v.translation,
  devanagari_to_check: v.devanagari_generated_from_iast ? v.devanagari : '',
});
const SYNC = ['quote', 'author', 'work', 'publication', 'location', 'themes', 'translation', 'devanagari_to_check'];
const NEW_COLUMNS = ['devanagari', 'translation', 'devanagari_to_check'];

// How the Quote Library stands against the file: { total, loaded, missing, changed } (rows: the tab's readPlain rows)
export function libraryStatus(rows = []) {
  const have = new Map(rows.map(r => [r.values.quote_id, r]));
  let loaded = 0, changed = 0;
  for (const v of VERSES) {
    const r = have.get(v.id); if (!r) continue;
    loaded++;
    const want = quoteRow(v);
    if (SYNC.some(k => String(r.values[k] ?? '') !== String(want[k] ?? '')) || (!r.values.devanagari && want.devanagari)) changed++;
  }
  return { total: VERSES.length, loaded, missing: VERSES.length - loaded, changed, date: LIBRARY_DATE };
}

// Put the verses in the Quote Library: new ones added in one write, changed ones brought in step. Run again whenever the file changes.
export async function loadLibrary(who) {
  await ensureColumns('Quote Library', NEW_COLUMNS, SOC);
  const tab = await readPlain('Quote Library', SOC);
  const have = new Map(tab.rows.map(r => [r.values.quote_id, r]));
  const add = VERSES.filter(v => !have.has(v.id)).map(quoteRow);
  const updates = [];
  for (const v of VERSES) {
    const r = have.get(v.id); if (!r) continue;
    const want = quoteRow(v), changes = {};
    for (const k of SYNC) if (String(r.values[k] ?? '') !== String(want[k] ?? '')) changes[k] = want[k];
    if (!r.values.devanagari && want.devanagari) changes.devanagari = want.devanagari;
    if (Object.keys(changes).length) updates.push({ row: r.row, changes });
  }
  if (add.length) await addPlainRows('Quote Library', add, { who, ...SOC, label: `${add.length} verses from the EP Sanskrit library (${LIBRARY_DATE})` });
  const cells = await updatePlainMany('Quote Library', updates, { who, ...SOC });
  return { added: add.length, updated: updates.length, cells };
}

// A verse as caption text: Devanāgarī (when checked), IAST, the translation, then who and where. Exactly as in the library.
export function verseText(v) {
  if (!v) return '';
  const dev = v.devanagari_generated_from_iast ? '' : v.devanagari;
  return [dev, v.iast, '', v.translation, `— ${[v.author, v.text].filter(Boolean).join(', ')}, ${v.reference}${v.translator === 'Visarga' ? ' (Visarga translation)' : ` (tr. ${v.translator})`}`]
    .filter((x, i) => x || i === 2).join('\n').replace(/^\n+/, '');
}

// Week number from Monday 5 Jan 2026, for rotating concepts and their verses without repeats
const weekNo = monday => Math.round((Date.parse(`${monday}T12:00:00Z`) - Date.parse('2026-01-05T12:00:00Z')) / (7 * 864e5));
const usable = CONCEPTS.filter(c => c.verses?.length);

// The concept for the week starting `monday` (only concepts with a verse in the library), and which of its verses that week uses
export function conceptForWeek(monday) {
  const w = weekNo(monday), n = usable.length;
  const c = usable[((w % n) + n) % n];
  return { concept: c, verse: byId[c.verses[Math.floor(w / n) % c.verses.length]] };
}

// What "Insert a concept" puts in the caption: the term line and one of its verses (never the draft note)
export const conceptLine = c => [c.iast, c.devanagari, c.rendering].filter(Boolean).join(' · ');
export function conceptInsert(c, monday) {
  const w = monday ? weekNo(monday) : 0;
  const v = byId[c.verses?.[((w % (c.verses.length || 1)) + (c.verses.length || 1)) % (c.verses.length || 1)]];
  return { concept_id: c.id, quote_id: v?.id || '', text: [conceptLine(c), verseText(v)].filter(Boolean).join('\n\n') };
}

// The concept list for the composer's picker (search by term, rendering, group or the words of its note)
export function searchConcepts(q = '', monday = '') {
  const s = String(q).trim().toLowerCase();
  return CONCEPTS.filter(c => !s || [c.iast, c.devanagari, c.rendering, c.group, c.note].some(x => String(x || '').toLowerCase().includes(s)))
    .map(c => ({ id: c.id, iast: c.iast, devanagari: c.devanagari, rendering: c.rendering, group: c.group, note: c.note, verses: c.verses.length, ...conceptInsert(c, monday) }));
}
