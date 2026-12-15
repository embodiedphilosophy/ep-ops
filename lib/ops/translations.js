// The translations social posts are made from (Dec 15 2026): the EP Sanskrit library (data/sanskrit-library.json) and any files uploaded to data/translations in this
// repository (see the README there). A yoga concept, storytelling carousel or Sanskrit translation post is made by searching a concept,
// then a passage; the Devanāgarī, IAST and translation are copied exactly as they are in the file, never retyped or written by a machine.
// The search functions are plain (no file access) so the tests can run them; readTranslations() reads the folder on the server.

const SKIP = new Set(['readme.md', 'example.json']);

// Search ignores diacritics, case and the usual romanisations (ś / ṣ / sh → s, ṛ → r, ṃ / ṅ → n…)
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/sh/g, 's').replace(/ri/g, 'r').replace(/[^\p{L}\p{N}ऀ-ॿ]+/gu, ' ').trim();

const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const list = v => (Array.isArray(v) ? v : String(v ?? '').split(/[;|]/)).map(x => String(x).trim()).filter(Boolean);

// A CSV file (a spreadsheet saved as CSV): one passage a row, headers named as in the README. Quoted fields may hold commas and line breaks.
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const src = String(text).replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.some(x => x.trim()));
  if (!head) return [];
  const keys = head.map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return body.map(r => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

// One file → passages. A JSON file is { work, author, translator, verses: [...] } (or a plain list of passages); a CSV is one passage a row.
export function passagesOf(name, text) {
  const file = slug(name.replace(/\.(json|csv)$/i, ''));
  let doc;
  if (/\.csv$/i.test(name)) doc = { verses: parseCsv(text) };
  else { doc = JSON.parse(text); if (Array.isArray(doc)) doc = { verses: doc }; }
  const head = { work: doc.work || doc.title || '', author: doc.author || '', translator: doc.translator || '', source: doc.source || '' };
  return (doc.verses || doc.passages || []).map((v, i) => {
    const p = {
      work: String(v.work || head.work).trim(), author: String(v.author || head.author).trim(), translator: String(v.translator || head.translator).trim(), source: String(v.source || head.source).trim(),
      ref: String(v.ref ?? v.reference ?? v.verse ?? '').trim(), devanagari: String(v.devanagari ?? '').trim(), iast: String(v.iast ?? v.sanskrit ?? '').trim(),
      translation: String(v.translation ?? v.english ?? '').trim(), concepts: list(v.concepts ?? v.concept ?? v.tags), note: String(v.note ?? '').trim(),
    };
    return { id: `${file}:${p.ref ? slug(p.ref) : i + 1}`, file: name, ...p };
  }).filter(p => p.translation && (p.iast || p.devanagari));
}

// The EP Sanskrit library (data/sanskrit-library.json, Dec 15 2026) as passages: each verse tagged with the library's concepts (its
// vocabulary: spanda, hṛdaya…) that list it. Themes are left off, so the concept search lists vocabulary, not broad themes. Devanāgarī generated from IAST (41 verses) is left off until someone has checked it, as in the Quote Library.
export function libraryPassages(lib) {
  const tags = new Map();
  for (const c of lib?.concepts || []) for (const id of c.verses || []) { const t = tags.get(id) || []; t.push(c.iast); tags.set(id, t); }
  return (lib?.verses || []).map(v => ({
    id: `sanskrit-library:${String(v.id).toLowerCase()}`, file: 'sanskrit-library.json', work: v.text || '', author: v.author || '', translator: v.translator || '', source: `EP Sanskrit library ${v.id}`,
    ref: v.reference || '', devanagari: v.devanagari_generated_from_iast ? '' : String(v.devanagari || '').trim(), iast: String(v.iast || '').trim(), translation: String(v.translation || '').trim(),
    concepts: [...new Set(tags.get(v.id) || [])], note: '',
  })).filter(p => p.translation && (p.iast || p.devanagari));
}

// The library's vocabulary by term: Devanāgarī and English rendering, shown beside a concept and searched ("vibration" finds spanda)
export const vocabOf = lib => Object.fromEntries((lib?.concepts || []).map(c => [fold(c.iast), { devanagari: c.devanagari, rendering: c.rendering }]));

// Every passage in the folder, plus the Sanskrit library. Problems (a file that won't read) come back as words, so the page can say which file to fix.
export async function readTranslations() {
  const fs = await import('node:fs/promises'), path = await import('node:path');
  const dir = path.join(process.cwd(), 'data/translations');
  const names = (await fs.readdir(dir).catch(() => [])).filter(n => /\.(json|csv)$/i.test(n) && !SKIP.has(n.toLowerCase())).sort();
  const passages = [], problems = [], seen = new Set();
  let vocab = {};
  try { const lib = JSON.parse(await fs.readFile(path.join(process.cwd(), 'data/sanskrit-library.json'), 'utf8')); vocab = vocabOf(lib); for (const p of libraryPassages(lib)) { seen.add(p.id); passages.push(p); } }
  catch (e) { problems.push(`sanskrit-library.json: ${e.message}`); }
  for (const n of names) {
    try {
      for (const p of passagesOf(n, await fs.readFile(path.join(dir, n), 'utf8'))) {
        let id = p.id, k = 2; while (seen.has(id)) id = `${p.id}-${k++}`;
        seen.add(id); passages.push({ ...p, id });
      }
    } catch (e) { problems.push(`${n}: ${e.message}`); }
  }
  return { passages, problems, files: names.length + 1, vocab };
}

const hay = p => fold([p.work, p.author, p.ref, p.iast, p.translation, p.concepts.join(' '), p.note].join(' '));
// Devanāgarī is searched as typed (folding would strip its vowel signs); everything else without diacritics
const deva = q => /[ऀ-ॿ]/.test(q) ? String(q).trim().split(/\s+/) : null;
const words = q => deva(q) || fold(q).split(' ').filter(Boolean);
const hits = (p, ws, raw = '') => deva(raw) ? deva(raw).every(w => p.devanagari.includes(w)) : ws.every(w => hay(p).includes(w));

// Concepts that fit a search: the concepts the passages are tagged with, best matches first, with how many passages carry each.
// An empty search lists the most-used concepts. skip: concepts already shown ("show me others"). With nothing tagged that fits,
// the search words themselves are offered when passages mention them.
export function searchConcepts(passages, q = '', { skip = [], limit = 8, vocab = {} } = {}) {
  const ws = words(q), skipped = new Set(skip.map(fold));
  const count = new Map();
  for (const p of passages) for (const c of p.concepts) { const k = fold(c); const x = count.get(k) || { concept: c, n: 0 }; x.n++; count.set(k, x); }
  const score = c => { const f = fold(c.concept), v = vocab[f], en = v ? fold(v.rendering) : ''; if (!ws.length) return 1; if (f === ws.join(' ')) return 4; if (f.startsWith(ws.join(' '))) return 3; if (ws.every(w => f.includes(w))) return 2;
    if (en && ws.every(w => en.includes(w))) return 2; if (v && deva(q) && deva(q).every(w => String(v.devanagari).includes(w))) return 2;
    return passages.some(p => p.concepts.some(x => fold(x) === f) && hits(p, ws, q)) ? 1 : 0; };
  let out = [...count.values()].map(c => ({ ...c, s: score(c) })).filter(c => c.s > 0 && !skipped.has(fold(c.concept)))
    .sort((a, b) => b.s - a.s || b.n - a.n || a.concept.localeCompare(b.concept)).slice(0, limit).map(({ concept, n }) => ({ concept, passages: n, ...(vocab[fold(concept)] || {}) }));
  if (!out.length && ws.length && !skipped.has(fold(q))) { const n = passages.filter(p => hits(p, ws, q)).length; if (n) out = [{ concept: q.trim(), passages: n, mentioned: true }]; }
  return out;
}

// Passages for a concept and/or a search, several at a time. skip: passage ids already shown ("more passages").
export function searchPassages(passages, { q = '', concept = '', skip = [], limit = 5 } = {}) {
  const ws = words(q), c = fold(concept), skipped = new Set(skip);
  const tagged = p => !c || p.concepts.some(x => fold(x) === c);
  const fits = p => !skipped.has(p.id) && (!ws.length || hits(p, ws, q)) && (tagged(p) || (!passages.some(x => x.concepts.some(y => fold(y) === c)) && hits(p, words(concept), concept)));
  return passages.filter(fits).slice(0, limit);
}

// The credit line a post carries for its passages
export const creditOf = list => [...new Set(list.map(p => [p.work && `${p.work}${p.ref ? ` ${p.ref}` : ''}`, p.translator && `tr. ${p.translator}`].filter(Boolean).join(', ')))].join(' · ');
