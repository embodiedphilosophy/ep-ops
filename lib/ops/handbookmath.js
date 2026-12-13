// The Handbook's pure rules (no imports): who may read a page, the reading order, search. Plain node can test them.
export const HB_TAB = 'Handbook';
export const HB_COLS = ['slug', 'title', 'order', 'body_md', 'audience', 'updated_by', 'updated_at'];
export const AUDIENCES = [['all', 'Everyone on the team'], ['staff', 'Staff'], ['directors', 'Directors and the interim lead']];
export const RESERVED = ['log', 'new', 'health'];   // addresses the Handbook uses itself (the leave log)

// who: { isStaff, lead } for the reader. A page with no audience is for everyone who can open the Handbook.
export const canRead = (audience, who) => { const a = String(audience || 'all').trim().toLowerCase(); return a === 'directors' ? !!who.lead : a === 'staff' ? !!who.staff || !!who.lead : true; };

export const toPage = v => ({ slug: String(v.slug || '').trim(), title: String(v.title || '').trim(), order: Number(v.order) || 0, body_md: String(v.body_md || ''), audience: String(v.audience || 'all').trim().toLowerCase() || 'all', updated_by: v.updated_by || '', updated_at: v.updated_at || '' });
// Reading order: the order column, then the title
export const inOrder = pages => [...pages].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Every word must be somewhere in the title or the text. A title hit ranks first. Each result carries a short snippet around the first word found in the text.
export function searchPages(pages, q, textOf = p => p.body_md) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out = [];
  for (const p of pages) {
    const title = norm(p.title), text = norm(textOf(p));
    if (!words.every(w => title.includes(w) || text.includes(w))) continue;
    const plain = textOf(p).replace(/\s+/g, ' '), at = norm(plain).indexOf(words.find(w => text.includes(w)) || words[0]);
    const from = Math.max(0, at - 50), snippet = at < 0 ? '' : (from ? '…' : '') + plain.slice(from, from + 150).trim() + (from + 150 < plain.length ? '…' : '');
    out.push({ page: p, snippet, score: words.filter(w => title.includes(w)).length * 10 + words.reduce((n, w) => n + (text.split(w).length - 1), 0) });
  }
  return out.sort((a, b) => b.score - a.score || a.page.order - b.page.order);
}
