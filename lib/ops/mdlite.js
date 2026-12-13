// A small, safe markdown reader for the Handbook. Pure (no imports), so plain node can test it. It never produces HTML: it returns
// blocks and inline pieces, and the page draws them as ordinary elements, so raw HTML typed into a page is shown as plain words.
// Supports: # headings (each gets an anchor), paragraphs, - / * bullet and 1. numbered lists (one level of nesting), > quotes,
// ``` code blocks, --- rules, | tables |, and inline **bold**, *italic*, `code` and [links](address).

export const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

// Only addresses that are safe to follow: web and mail addresses, this dashboard's own pages, and a place on the same page
export const safeHref = h => {
  const s = String(h || '').trim();
  if (/^(https?:\/\/|mailto:)/i.test(s) && !/[\s"<>]/.test(s)) return s;
  if (/^(\/ops(\/|\?|#|$)|#[\w-]+$)/.test(s) && !/[\s"<>]/.test(s)) return s;
  return '';
};

const PUNCT = /[\\`*_[\]]/;
export function inline(src) {
  const out = []; let s = String(src ?? ''), buf = '';
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
  while (s.length) {
    let m;
    if (s[0] === '\\' && s.length > 1 && PUNCT.test(s[1])) { buf += s[1]; s = s.slice(2); continue; }
    if ((m = /^`([^`]+)`/.exec(s))) { flush(); out.push({ t: 'code', v: m[1] }); s = s.slice(m[0].length); continue; }
    if ((m = /^\*\*([^*]+?)\*\*/.exec(s)) || (m = /^__([^_]+?)__/.exec(s))) { flush(); out.push({ t: 'b', c: inline(m[1]) }); s = s.slice(m[0].length); continue; }
    if ((m = /^\*([^*\s][^*]*?)\*/.exec(s)) || (m = /^_([^_\s][^_]*?)_(?![\w])/.exec(s))) { flush(); out.push({ t: 'i', c: inline(m[1]) }); s = s.slice(m[0].length); continue; }
    if ((m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(s))) {
      flush(); const href = safeHref(m[2]);
      if (href) out.push({ t: 'a', href, ext: /^(https?:|mailto:)/i.test(href), c: inline(m[1]) }); else out.push(...inline(m[1]));
      s = s.slice(m[0].length); continue;
    }
    buf += s[0]; s = s.slice(1);
  }
  flush(); return out;
}
export const inlineText = nodes => nodes.map(n => n.v ?? inlineText(n.c || [])).join('');

const cells = line => { let l = line.trim(); if (l.startsWith('|')) l = l.slice(1); if (l.endsWith('|') && !l.endsWith('\\|')) l = l.slice(0, -1); return l.split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').trim()); };
const isSep = line => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line) && line.includes('-') && (line.includes('|') || /^\s*:?-+:?\s*$/.test(line));
const bullet = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

export function parse(md) {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n'), blocks = [], used = new Map();
  const uniq = base => { const b = base || 'section', n = used.get(b) || 0; used.set(b, n + 1); return n ? `${b}-${n + 1}` : b; };
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if (/^```/.test(line)) { const body = []; i++; while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]); i++; blocks.push({ t: 'code', v: body.join('\n') }); continue; }
    if ((m = /^(#{1,4})\s+(.*?)\s*#*\s*$/.exec(line))) { const c = inline(m[2]); blocks.push({ t: 'h', l: m[1].length, c, id: uniq(slugify(inlineText(c))) }); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { blocks.push({ t: 'hr' }); i++; continue; }
    if (line.includes('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line).map(inline), rows = []; i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(cells(lines[i++]).map(inline));
      blocks.push({ t: 'table', head, rows }); continue;
    }
    if (/^>/.test(line)) { const q = []; while (i < lines.length && /^>/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, '')); blocks.push({ t: 'quote', blocks: parse(q.join('\n')) }); continue; }
    if ((m = bullet.exec(line))) {
      const ordered = /\d/.test(m[2]), items = []; const base = m[1].length;
      while (i < lines.length && lines[i].trim()) {
        const x = bullet.exec(lines[i]);
        if (x && x[1].length <= base) { items.push({ c: inline(x[3]), sub: null }); i++; }
        else if (x && items.length) { const sub = []; while (i < lines.length && lines[i].trim() && bullet.test(lines[i]) && bullet.exec(lines[i])[1].length > base) sub.push(lines[i++]); const p = parse(sub.map(l => l.slice(Math.min(base + 2, l.length - l.trimStart().length))).join('\n')); items[items.length - 1].sub = p; }
        else if (/^\s+\S/.test(lines[i]) && items.length) { items[items.length - 1].c.push(...inline(' ' + lines[i].trim())); i++; }
        else break;
      }
      blocks.push({ t: 'list', ordered, items }); continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,4}\s|>|\s*([-*_])(\s*\2){2,}\s*$)/.test(lines[i]) && !bullet.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isSep(lines[i + 1]))) para.push(lines[i++].trim());
    if (para.length) blocks.push({ t: 'p', c: inline(para.join(' ')) }); else i++;
  }
  return blocks;
}

// The plain words of a page (for search and snippets)
export function plainText(md) {
  const walk = bs => bs.map(b => b.t === 'h' || b.t === 'p' ? inlineText(b.c) : b.t === 'code' ? b.v : b.t === 'quote' ? walk(b.blocks)
    : b.t === 'list' ? b.items.map(it => inlineText(it.c) + (it.sub ? ' ' + walk(it.sub) : '')).join('\n')
    : b.t === 'table' ? [b.head, ...b.rows].map(r => r.map(inlineText).join(' ')).join('\n') : '').join('\n');
  return walk(parse(md));
}
// The headings of a page, for "On this page"
export const outline = md => parse(md).filter(b => b.t === 'h' && b.l <= 3).map(b => ({ id: b.id, level: b.l, text: inlineText(b.c) }));
