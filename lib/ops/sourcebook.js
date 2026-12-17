// The Sādhaka's Sourcebook (Dec 17 2026): Jacob Kyle's sourcebook for Sādhana School, 2nd edition (EP Press), as structured data in
// data/sadhakas-sourcebook.json (built from the printed interior by scripts/import-sourcebook.py). It feeds the passage picker on the
// teaching posts: Part 1 and Part 2 as paragraphs of prose, Part 4 as verses with the book's IAST, translation and commentary. The book
// prints no Devanāgarī for its verses, so theirs is converted from the IAST and checked by a director (lib/ops/stotra.js) before it posts.

let cache = null;
export async function readSourcebook() {
  if (cache) return cache;
  const fs = await import('node:fs/promises'), path = await import('node:path');
  cache = JSON.parse(await fs.readFile(path.join(process.cwd(), 'data/sadhakas-sourcebook.json'), 'utf8'));
  return cache;
}

// The parts a post can quote from, in the book's order: the letter, Parts 1 and 2 (prose), the reading note and Part 4 (verses)
export const quotable = book => book.sections.filter(s => ['0', '1', '2', '4'].includes(s.part));

// A Part 4 entry in the shape Song of Sādhana's verses have, so a Stotra post takes either: the text stands where the hymn does
export function sourcebookVerse(book, id) {
  const p = book.passages.find(x => x.id === id && x.kind === 'verse' && x.iast);
  if (!p) return null;
  const s = book.sections.find(x => x.id === p.section) || {};
  return { id: p.id, hymn: s.title, hymn_en: p.label || '', ref: p.ref, iast: p.iast, devanagari: p.devanagari, translation: p.translation, commentary: p.commentary || [], page: p.page, section: p.section };
}
