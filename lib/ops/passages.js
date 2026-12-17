// The passage picker's library (Dec 17 2026; design: the "Quote picker for social posts" canvas). One shape for every source a teaching
// post can quote, so the picker browses them all the same way: a source's contents on the left (hymns, texts, sections, articles),
// that part's passages in order in the middle, the chosen passage whole on the right.
//   song         Song of Sādhana (lib/ops/stotra.js): hymns → verses. Devanāgarī checked by a director before it posts.
//   translations EP's translations (lib/ops/translations.js): texts → passages.
//   sourcebook   The Sādhaka's Sourcebook (lib/ops/sourcebook.js): sections → paragraphs (Parts 1–2) or verses (Part 4, checked like Song).
//   articles     EP's own articles: the Tarka archive (lib/ops/tarka.js) by category → each article's saved quotes (Quote Library) and
//                its full text, any sentence of which can become the quote (copied exactly; saved to the Quote Library when posted).
// mode 'verse' (Stotra) offers only verses with Sanskrit, from Song of Sādhana and the Sourcebook's Part 4; 'any' (Upadeśa) offers all.
// The picker opens on the part least used lately, so the feed works through a book instead of starting it again each time.
import { readPlain } from './store';
import { fold, readTranslations, creditOf } from './translations';
import { verses as songVerses, readChecks, merged } from './stotra';
import { readSourcebook, quotable } from './sourcebook';
import { archiveArticles, getPiece, plain } from './tarka';
import { splitSentences, excerptOf } from './sentences';

export const SOURCES = {
  articles: { key: 'articles', name: 'EP Articles', kind: 'Articles', modes: ['any'] },
  translations: { key: 'translations', name: 'Translations', kind: 'Texts', modes: ['any'] },
  song: { key: 'song', name: 'Song of Sādhana', kind: 'Hymns', modes: ['any', 'verse'] },
  sourcebook: { key: 'sourcebook', name: 'The Sādhaka’s Sourcebook', kind: 'Sections', modes: ['any', 'verse'] },
};
export const sourcesFor = mode => Object.values(SOURCES).filter(s => s.modes.includes(mode === 'verse' ? 'verse' : 'any'));
const SOCIAL = { sheet: 'social', light: true };
const slug = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ARTICLE_CATS = ['Yoga Philosophy', 'Dharma Studies', 'MindBody Studies'];

// ---------- each source as { groups: [{ id, name, sub, count, cat }], items: groupId → [item] } ----------
// An item: { id, src, group, ref, label, kind: verse|prose|quote|sentence, iast, devanagari, text, commentary[], needsCheck, checked, credit, work }
async function song() {
  const { book, list } = await songVerses();
  const groups = [], items = {};
  for (const v of list) {
    if (v.setAside) continue;
    const id = slug(v.hymn);
    if (!items[id]) { items[id] = []; groups.push({ id, name: v.hymn, sub: v.hymn_en || '' }); }
    items[id].push({ id: v.id, src: 'song', group: id, ref: `Verse ${v.ref}`, kind: 'verse', iast: v.iast, devanagari: v.devanagari, text: v.translation,
      commentary: [], needsCheck: true, checked: v.checked, credit: `${book.work} · ${book.publisher}`, work: v.hymn, hymnEn: v.hymn_en || '', verseRef: v.ref });
  }
  groups.forEach(g => { g.count = items[g.id].length; g.unit = 'verse'; });
  return { groups, items, blurb: `${list.filter(v => !v.setAside).length} verses in ${groups.length} hymns` };
}

async function translations() {
  const { passages } = await readTranslations();
  const groups = [], items = {};
  for (const p of passages) {
    const id = slug(p.work || 'other');
    if (!items[id]) { items[id] = []; groups.push({ id, name: p.work || 'Other', sub: [p.author, p.translator && `tr. ${p.translator}`].filter(Boolean).join(' · ') }); }
    items[id].push({ id: p.id, src: 'translations', group: id, ref: p.ref || '', kind: 'verse', iast: p.iast, devanagari: p.devanagari, text: p.translation,
      commentary: [], needsCheck: false, checked: true, credit: creditOf([p]), work: p.work });
  }
  groups.forEach(g => { g.count = items[g.id].length; g.unit = 'passage'; });
  groups.sort((a, b) => b.count - a.count);
  return { groups, items, blurb: `${passages.length} passages from ${groups.length} texts` };
}

async function sourcebook(mode) {
  const book = await readSourcebook(), checks = await readChecks();
  const credit = `${book.work} · ${book.publisher}`;
  const groups = [], items = {};
  for (const s of quotable(book)) {
    const list = book.passages.filter(p => p.section === s.id && (mode !== 'verse' || (p.kind === 'verse' && p.iast)));
    if (!list.length) continue;
    const part = s.part === '0' ? 'Letter' : s.part === '4' ? 'Part 4' : `Part ${s.part}`;
    groups.push({ id: s.id, name: s.title.replace(/^[IVX]+\. /, ''), sub: [part, s.subtitle].filter(Boolean).join(' · '), count: list.length, unit: list[0].kind === 'verse' ? 'verse' : 'passage' });
    items[s.id] = list.map(p => {
      const c = p.kind === 'verse' ? merged(p, checks[p.id]) : p;
      const title = s.title.replace(/^[IVX]+\. /, ''), prose = p.kind === 'prose';
      // prose names the book on the card (“The Sādhaka’s Sourcebook · Mantra”); a verse names its text and verse, as Song of Sādhana's do
      return { id: p.id, src: 'sourcebook', group: s.id, ref: prose ? '' : p.ref, label: prose ? (p.heading && p.heading !== s.title ? p.heading : '') : p.label || '', kind: prose ? 'prose' : 'verse',
        iast: p.iast || '', devanagari: p.kind === 'verse' ? c.devanagari : '', text: p.translation || p.text, commentary: p.commentary || [],
        needsCheck: p.kind === 'verse' && !!p.iast, checked: p.kind === 'verse' ? !!c.checked : true, setAside: !!c.setAside, credit, work: prose ? `${book.work} · ${title}` : title, page: p.page };
    }).filter(i => !i.setAside);
  }
  return { groups, items, blurb: `${book.edition} · ${book.passages.length} passages` };
}

// The Quote Library's article quotes, keyed by the article's title (folded), so each article shows the lines already saved from it
async function quoteLibrary() {
  const t = await readPlain('Quote Library', SOCIAL).catch(() => null);
  const by = {};
  for (const r of t?.rows || []) {
    const v = r.values;
    if (!String(v.quote_id || '').startsWith('Q') || !String(v.quote || '').trim()) continue;
    (by[fold(v.work)] ||= []).push({ id: `quote:${v.quote_id}`, quote_id: v.quote_id, text: String(v.quote).trim(), verified: String(v.verified).toUpperCase() === 'TRUE', work: String(v.work || '').trim(), author: String(v.author || '').trim() });
  }
  return by;
}
const articleCredit = a => `${[a.author, a.title && `“${a.title}”`].filter(Boolean).join(', ')} · Embodied Philosophy`;
async function articles() {
  const [list, quotes] = await Promise.all([archiveArticles(), quoteLibrary()]);
  const groups = [], items = {};
  for (const a of list) {
    const cat = (a.categories || []).find(c => ARTICLE_CATS.includes(c));
    if (!cat) continue;
    const saved = quotes[fold(a.title)] || [];
    groups.push({ id: a.id, name: a.title, sub: [a.author, String(a.published || '').slice(0, 4)].filter(Boolean).join(' · '), cat, count: saved.length, unit: 'quote', article: true });
    items[a.id] = saved.map(q => ({ id: q.id, quote_id: q.quote_id, src: 'articles', group: a.id, ref: '', kind: 'quote', iast: '', devanagari: '', text: q.text, commentary: [],
      needsCheck: false, checked: q.verified, unverified: !q.verified, credit: articleCredit(a), work: a.title, author: a.author || '' }));
  }
  // quotes from an article the archive doesn't hold still show, under their own title
  const seen = new Set(list.map(a => fold(a.title)));
  for (const [k, saved] of Object.entries(quotes)) {
    if (seen.has(k) || !saved.length) continue;
    const q0 = saved[0], id = `q-${slug(k).slice(0, 60)}`;
    groups.push({ id, name: q0.work || 'Untitled', sub: q0.author || '', cat: '', count: saved.length, unit: 'quote', article: false });
    items[id] = saved.map(q => ({ id: q.id, quote_id: q.quote_id, src: 'articles', group: id, ref: '', kind: 'quote', iast: '', devanagari: '', text: q.text, commentary: [],
      needsCheck: false, checked: q.verified, unverified: !q.verified, credit: articleCredit({ title: q.work, author: q.author }), work: q.work, author: q.author }));
  }
  const cats = ARTICLE_CATS.map(c => ({ name: c, count: groups.filter(g => g.cat === c).length }));
  return { groups, items, cats, blurb: `${groups.length} articles · ${Object.values(items).flat().length} saved quotes` };
}

const LOAD = { song, translations, sourcebook, articles };
async function load(src, mode) {
  if (!LOAD[src] || !SOURCES[src].modes.includes(mode === 'verse' ? 'verse' : 'any')) throw new Error('That source isn’t offered for this post');
  return LOAD[src](mode);
}

// ---------- what the picker asks for ----------
// The source's contents, and the part to open on: the one used least lately on this kind of post
export async function contents(src, mode, { type = '' } = {}) {
  const s = await load(src, mode);
  const start = await leastUsed(src, s.groups, type);
  return { source: SOURCES[src], blurb: s.blurb, groups: s.groups, cats: s.cats || null, start };
}

// One part's passages in order; an article also brings its text, split into paragraphs of sentences
export async function part(src, mode, groupId) {
  const s = await load(src, mode), g = s.groups.find(x => x.id === groupId);
  if (!g) throw new Error('That part isn’t in this source');
  const out = { group: g, items: s.items[groupId] || [] };
  if (src === 'articles' && g.article) out.text = await articleText(groupId);
  return out;
}

// Search one source or all of them: words of the passage, the part's name, a reference
export async function search(src, mode, q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return { results: [] };
  const srcs = src === 'all' ? sourcesFor(mode).map(x => x.key) : [src];
  const results = [];
  for (const k of srcs) {
    const s = await load(k, mode);
    for (const g of s.groups) {
      const hay = fold(`${g.name} ${g.sub}`);
      const hits = (s.items[g.id] || []).filter(i => { const h = `${hay} ${fold(`${i.ref} ${i.label} ${i.iast} ${i.text}`)}`; return words.every(w => h.includes(w)); });
      const titleHit = src !== 'all' && k === 'articles' && !hits.length && words.every(w => hay.includes(w));
      if (hits.length || titleHit) results.push({ src: k, group: g, items: hits.slice(0, 20) });
      if (results.length >= 60) break;
    }
  }
  return { results };
}

// One passage, for the post and its renderer. An article sentence (id "<article>#<n>") is read from the article itself.
export async function passageById(src, id, mode = 'any') {
  // part of a long passage: some of its sentences, in order
  const ex = String(id).match(/^(.+)~(\d+)-(\d+)$/);
  if (ex) {
    const p = await passageById(src, ex[1], mode), a = Number(ex[2]), b = Number(ex[3]);
    if (!p || b < a || b >= splitSentences(p.text).length) return null;
    return { ...p, id, text: excerptOf(p.text, a, b), excerpt: true };
  }
  if (src === 'articles' && /#\d+$/.test(id)) {
    const [aid, n] = id.split('#'), t = await articleText(aid);
    const text = t?.paragraphs.flat()[Number(n)];
    if (!text) return null;
    return { id, src, group: aid, ref: '', kind: 'sentence', iast: '', devanagari: '', text, commentary: [], needsCheck: false, checked: true,
      credit: articleCredit(t.article), work: t.article.title, author: t.article.author || '', article: t.article };
  }
  const s = await load(src, mode);
  for (const list of Object.values(s.items)) { const i = list.find(x => x.id === id); if (i) return i; }
  return null;
}

// ---------- articles ----------
const sentences = para => splitSentences(para).filter(x => x.length >= 25 && x.length <= 320);
export async function articleText(id) {
  const d = await getPiece(id, { body: true });
  if (!d || d.source !== 'archive') return null;
  const paras = String(d.body_html || '').split(/<\/(?:p|h[1-6]|li|blockquote)>|<br\s*\/?>/i).map(plain).map(x => x.trim()).filter(x => x.length > 40);
  let n = 0;
  const paragraphs = paras.map(sentences).filter(p => p.length);
  return { article: { id: d.id, title: d.title, author: d.author || '', published: d.published || '', url: d.url || '' },
    paragraphs, numbered: paragraphs.map(p => p.map(text => ({ n: n++, text }))) };
}

// ---------- where to open ----------
// The posts already made from this source (Weekly Plan: the post's saved fields), newest first, as the parts they quoted
async function usedGroups(src, groups, type) {
  const t = await readPlain('Weekly Plan', SOCIAL).catch(() => null);
  const ids = new Map();
  for (const g of groups) ids.set(g.id, g.id);
  const out = [];
  const rows = (t?.rows || []).map(r => r.values).filter(v => !type || v.template_id === type).sort((a, b) => String(b.publish_date).localeCompare(String(a.publish_date)));
  const s = src === 'articles' ? null : await load(src, 'any').catch(() => null);
  for (const v of rows) {
    let f = {}; try { f = JSON.parse(v.template_fields || '{}'); } catch {}
    const fsrc = f.src || (v.template_id === 'stotra' ? 'song' : 'translations');
    if (fsrc !== src) continue;
    const id = f.verse_id || f.passage_id || '';
    let g = f.group || '';
    if (!g && s) for (const [gid, list] of Object.entries(s.items)) if (list.some(x => x.id === id)) { g = gid; break; }
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}
async function leastUsed(src, groups, type) {
  if (!groups.length) return '';
  const used = await usedGroups(src, groups, type).catch(() => []);
  const order = groups.map(g => g.id);
  // after the part used most recently (or, with no history, a part that moves on each day), the first not used in a while
  const day = Math.floor(Date.now() / 864e5);
  const from = used.length ? order.indexOf(used[0]) : day % order.length - 1;
  const recent = new Set(used.slice(0, Math.max(1, Math.min(order.length - 1, 6))));
  for (let k = 1; k <= order.length; k++) { const id = order[(from + k + order.length) % order.length]; if (!recent.has(id)) return id; }
  return order[0];
}
