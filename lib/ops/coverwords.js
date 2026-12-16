// A Reel's cover words (Dec 16 2026): three words, four at most, suggested from the clip's own description (the teacher's words in
// quotation marks that every Reel clip arrives with). The model offers a handful; code keeps only short, clean ones, and phrases cut
// straight from the quote are always added, so there are choices even without the drafting key. Staff can still type their own.
import { ask } from './adsask';

export const MAX_WORDS = 4, MAX_CHARS = 40;
const SMALL = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'to', 'and', 'or', 'as', 'at', 'by', 'for', 'from', 'with', 'into', 'is', 'are', 'was', 'be', 'it', 'its', 'this', 'that', 'your', 'our', 'my', 'you', 'we', 'i', 'he', 'she', 'they', 'so', 'but', 'if', 'then', 'just', 'like', 'very', 'all', 'says', 'said']);
const count = s => s.split(/\s+/).filter(Boolean).length;
const tidy = s => String(s || '').replace(/[“”"«»]/g, '').replace(/[.,;:!?…]+$/g, '').replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, '').replace(/\s+/g, ' ').trim();
// Title case for the cover, but small words stay small inside the phrase (as on the existing covers: "The branching heart")
const asCover = s => { const t = tidy(s); return t ? t[0].toUpperCase() + t.slice(1) : ''; };

// The quote out of a drafted Reel caption: the first part in quotation marks, else the first paragraph
export function quoteOf(caption) {
  const c = String(caption || '');
  const m = c.match(/[“"]([^”"]{8,})[”"]/);
  return (m ? m[1] : c.split(/\n\s*\n/)[0]).replace(/\s+/g, ' ').trim();
}

// Phrases of two to four words cut from the quote: noun phrases like "the ocean of bliss", short clauses, and a named teacher
// or text ("Lalleshwari"). Never starting or ending on a small word.
export function phrasesFrom(text) {
  const out = [], seen = new Set();
  const add = p => { const v = asCover(p), k = v.toLowerCase(); if (v && count(v) >= 2 && count(v) <= MAX_WORDS && v.length <= MAX_CHARS && !seen.has(k)) { seen.add(k); out.push(v); } };
  const clauses = String(text || '').split(/[.;:!?,—–()]+|\s-\s/).map(tidy).filter(Boolean);
  for (const c of clauses) {
    const w = c.split(' ');
    // "the X of (the) Y" → "The X of Y"
    for (let i = 0; i < w.length - 2; i++) {
      if (/^of$/i.test(w[i + 1]) && !SMALL.has(w[i].toLowerCase())) {
        const y = SMALL.has((w[i + 2] || '').toLowerCase()) && /^(the|a|an)$/i.test(w[i + 2]) ? w[i + 3] : w[i + 2];
        if (!y || SMALL.has(y.toLowerCase())) continue;
        const k = w.indexOf(y, i + 2), z = w[k + 1] && !SMALL.has(w[k + 1].toLowerCase()) && !/ing$/i.test(w[k + 1]) ? ` ${w[k + 1]}` : '';
        const core = `${w[i]} of ${y}${z}`, the = /^the$/i.test(w[i - 1] || '') && count(core) < MAX_WORDS ? 'The ' : '';
        add(the + core);
      }
    }
    if (count(c) <= MAX_WORDS && count(c) >= 2 && !SMALL.has(w.at(-1).toLowerCase())) add(c);
  }
  // Runs of meaningful words: "inner world", "universal consciousness"
  for (const c of clauses) {
    const w = c.split(' ');
    let run = [];
    const flush = () => { if (run.length >= 2) add((run.length === 3 && !/ing$/i.test(run[2]) ? run : run.slice(0, 2)).join(' ')); run = []; };
    for (const x of w) { if (SMALL.has(x.toLowerCase()) || x.length < 3) flush(); else run.push(x); }
    flush();
  }
  return out;
}

// Keep a suggestion only if it is short, has no quotation marks or hashtags, and isn't already there
export function clean(list, have = []) {
  const seen = new Set(have.map(x => x.toLowerCase())), out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (typeof s !== 'string' || /[#@\n]|https?:/.test(s)) continue;
    const v = asCover(s);
    if (!v || count(v) > MAX_WORDS || v.length > MAX_CHARS || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase()); out.push(v);
  }
  return out;
}

const SYSTEM = 'You suggest the words for an Instagram Reel cover for Embodied Philosophy, a school of yoga philosophy and Indian contemplative traditions. '
  + 'You are given what the teacher says in the clip. Suggest 8 cover lines of two to four words each (three is best) that would make someone stop and watch. '
  + 'Stay close to the teacher\'s own words and images; keep Sanskrit and names as written; no hashtags, no emoji, no quotation marks, no clickbait, no promises. '
  + 'Answer only with JSON: {"options": ["…", "…"]}';

// → { options: [...], from: 'model' | 'quote' }
export async function suggestCoverWords({ caption = '', title = '', avoid = [] } = {}) {
  const quote = quoteOf(caption).slice(0, 1200);
  const local = phrasesFrom(quote);
  if (!quote) return { options: [], from: 'quote' };
  const r = await ask(SYSTEM, { kind: 'reel_cover_words', quote, session: String(title || '').slice(0, 150), not_these: avoid.slice(0, 20) }, { timeoutMs: 20000, maxTokens: 400 });
  const model = r.state === 'ok' ? clean(r.json?.options).filter(o => !avoid.some(a => a.toLowerCase() === o.toLowerCase())) : [];
  const options = [...model, ...clean(local, model).filter(o => !avoid.some(a => a.toLowerCase() === o.toLowerCase()))].slice(0, 10);
  return { options, from: model.length ? 'model' : 'quote' };
}
