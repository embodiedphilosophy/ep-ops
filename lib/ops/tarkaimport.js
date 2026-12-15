// Reading the old embodiedphilosophy.com: the static snapshot of the WordPress site at archive.embodiedphilosophy.com (Vercel project
// ep-archive; category pages 2+ come from ep-archive-pages through its routing rule). There is no database or API behind it, so the
// one-off import reads each article page: its structured data (JSON-LD), its meta tags and its body. Read only: it never writes anywhere
// but Ops's own database (lib/ops/tarka.js). The same body cleaner tidies an outside essay when it is queued.
import { upsertArchive, markReposts, plain, wordCount } from './tarka';

export const ARCHIVE = () => (process.env.TARKA_ARCHIVE_ORIGIN || 'https://archive.embodiedphilosophy.com').replace(/\/+$/, '');
// The old site's four categories: address → the name Tarka staff know
export const CATEGORY_SLUGS = { 'yoga-philosophy': 'Yoga Philosophy', 'dharma-studies': 'Dharma Studies', 'mindbody-studies': 'MindBody Studies', 'chitheads-podcast': 'Podcast' };
// Top-level addresses that are never articles
const NOT_ARTICLE = /^(category|tag|author|page|glossary|app|wp-[a-z-]+|feed|comments|search|cart|checkout|my-account|account|login|about|contact|privacy-policy|terms[a-z-]*|events?|courses?|podcast|membership|shop|donate|newsletter|faculty|teachers|sadhana-school|wisdom-school|tarka|sitemap[a-z0-9_-]*|xmlrpc)$/i;
const UA = { 'user-agent': 'EP Ops (Tarka republishing import)' };

async function get(u, { timeout = 15000 } = {}) {
  const r = await fetch(u, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(timeout), cache: 'no-store' });
  return { ok: r.ok, status: r.status, text: r.ok ? await r.text() : '' };
}

// ---------- decoding ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };
export const decode = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? decode(m[2] ?? m[3] ?? m[4] ?? '') : ''; };
const meta = (html, key) => { const out = []; for (const m of html.matchAll(/<meta\b[^>]*>/gi)) { const t = m[0]; if ((attr(t, 'property') || attr(t, 'name')).toLowerCase() === key) out.push(attr(t, 'content')); } return out; };
const titleCase = s => String(s || '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

// ---------- which pages are articles ----------
// The address of an article: one path segment on the archive's own host (https://archive…/some-essay-title/)
export function articleSlug(href, base = ARCHIVE()) {
  let u; try { u = new URL(href, base + '/'); } catch { return ''; }
  const b = new URL(base + '/');
  if (u.host.replace(/^www\./, '') !== b.host.replace(/^www\./, '') && !/(^|\.)embodiedphilosophy\.com$/.test(u.host)) return '';
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length !== 1 || /\.[a-z0-9]{2,4}$/i.test(parts[0]) || NOT_ARTICLE.test(parts[0])) return '';
  return parts[0].toLowerCase();
}
// Article links on a category listing page: the links inside each <article> (else the entry titles)
export function listingLinks(html, base = ARCHIVE()) {
  // the old theme (Plume) has no <article>: its cards sit in <main>, outside the header, menus and footer
  const blocks = [...html.matchAll(/<article\b[\s\S]*?<\/article>/gi)].map(m => m[0]);
  const main = /<main\b[^>]*>/i.exec(html);
  const titles = [...html.matchAll(/<h[1-4][^>]*class="[^"]*(entry|post)-title[^"]*"[\s\S]*?<\/h[1-4]>/gi)].map(m => m[0]);
  const scope = blocks.length ? blocks : main ? [balanced(html, main.index, 'main')] : titles;
  const out = new Set();
  for (const b of scope) for (const m of b.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)) { const s = articleSlug(m[1], base); if (s) out.add(s); }
  return [...out];
}
// Every article address, with the categories whose listings name it. Sitemaps first; the category listings (all their pages) always,
// because they also say which category each article is in.
export async function listArticles({ base = ARCHIVE(), maxPages = 80 } = {}) {
  const found = new Map();   // slug → Set(category)
  const add = (slug, cat) => { if (!found.has(slug)) found.set(slug, new Set()); if (cat) found.get(slug).add(cat); };
  for (const sm of ['/post-sitemap.xml', '/wp-sitemap-posts-post-1.xml', '/sitemap.xml']) {
    const r = await get(base + sm).catch(() => null);
    if (!r?.ok) continue;
    for (const m of r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) { const s = articleSlug(decode(m[1]), base); if (s) add(s); }
  }
  for (const [slug, name] of Object.entries(CATEGORY_SLUGS)) {
    let before = -1;
    for (let p = 1; p <= maxPages; p++) {
      const r = await get(`${base}/category/${slug}/${p > 1 ? `page/${p}/` : ''}`).catch(() => null);
      if (!r?.ok) break;
      const links = listingLinks(r.text, base);
      for (const s of links) add(s, name);
      if (!links.length || found.size === before) break;
      before = found.size;
    }
  }
  return [...found].map(([slug, cats]) => ({ slug, url: `${base}/${slug}/`, categories: [...cats] }));
}

// ---------- reading one article ----------
function jsonLd(html) {
  const nodes = [];
  for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const j = JSON.parse(m[1].trim()); for (const x of [].concat(j)) nodes.push(...(x['@graph'] ? x['@graph'] : [x])); } catch {}
  }
  return nodes;
}
const typeIs = (n, re) => [].concat(n?.['@type'] || []).some(t => re.test(t));
function fromLd(nodes) {
  const byId = new Map(nodes.filter(n => n['@id']).map(n => [n['@id'], n]));
  const ref = x => (x && x['@id'] && byId.get(x['@id'])) || x;
  const art = nodes.find(n => typeIs(n, /^(Article|BlogPosting|NewsArticle|ScholarlyArticle)$/)) || {};
  const page = nodes.find(n => typeIs(n, /^WebPage$/)) || {};
  const author = [].concat(art.author || []).map(ref).map(a => (typeof a === 'string' ? a : a?.name) || '').filter(Boolean);
  const img = ref([].concat(art.image || art.thumbnailUrl || page.primaryImageOfPage || page.image || [])[0]);
  return {
    title: decode(art.headline || page.name || ''), author: decode(author.join(' and ')),
    published: art.datePublished || page.datePublished || '', modified: art.dateModified || page.dateModified || '',
    image_url: typeof img === 'string' ? img : img?.url || img?.contentUrl || '',
    sections: [].concat(art.articleSection || []).map(decode), keywords: (Array.isArray(art.keywords) ? art.keywords : String(art.keywords || '').split(',')).map(s => decode(s).trim()).filter(Boolean),
    description: decode(art.description || page.description || ''),
  };
}
// The element that starts at `from` (an opening tag), up to its matching close
function balanced(html, from, tag) {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = from;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    if (m[0].endsWith('/>')) continue;
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(from, m.index + m[0].length);
  }
  return html.slice(from);
}
const BODY_CLASSES = ['entry-content', 'post-content', 'article-content', 'single-content', 'td-post-content', 'post-body', 'the-content', 'article-body', 'post-entry', 'blog-content', 'body-content', 'markup'];
export function bodyOf(html) {
  for (const c of BODY_CLASSES) {
    const m = new RegExp(`<(div|section|article)\\b[^>]*class\\s*=\\s*["'][^"']*\\b${c}\\b[^"']*["'][^>]*>`, 'i').exec(html);
    if (m) { const el = balanced(html, m.index, m[1]); return el.slice(el.indexOf('>') + 1, el.lastIndexOf('<')); }
  }
  const a = /<article\b[^>]*>/i.exec(html);
  if (a) { const el = balanced(html, a.index, 'article'); return el.slice(el.indexOf('>') + 1, el.lastIndexOf('<')); }
  const main = /<main\b[^>]*>/i.exec(html);
  if (main) { const el = balanced(html, main.index, 'main'); return el.slice(el.indexOf('>') + 1, el.lastIndexOf('<')); }
  return '';
}
// Remove an element (and everything in it) whose class matches
function dropByClass(html, re) {
  let out = html, guard = 0;
  for (;;) {
    const m = new RegExp(`<(div|section|aside|ul|nav|p|span|figure|footer|form)\\b[^>]*class\\s*=\\s*["'][^"']*(${re.source})[^"']*["'][^>]*>`, 'i').exec(out);
    if (!m || ++guard > 200) return out;
    const el = balanced(out, m.index, m[1]);
    out = out.slice(0, m.index) + out.slice(m.index + el.length);
  }
}
const KEEP = { a: ['href'], img: ['src', 'alt'], iframe: ['src'], ol: ['start'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'] };
const BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'figure', 'figcaption', 'img', 'hr', 'br', 'pre', 'code', 'em', 'i', 'strong', 'b', 'a', 'sup', 'sub', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'iframe', 'cite', 'u', 's']);
// Theme markup and plugin leftovers out; text, headings, quotes, lists, links, images, footnotes and embeds kept (embeds as links)
export function cleanBody(html, base = ARCHIVE()) {
  let h = String(html || '');
  h = h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|form|button|svg|template|select|textarea|object)\b[\s\S]*?<\/\1>/gi, '').replace(/<(input|link|meta)\b[^>]*>/gi, '');
  h = dropByClass(h, /sharedaddy|share|social|jp-relatedposts|related|sidebar|addtoany|a2a_|newsletter|subscribe|mc4wp|author-box|post-author|post-tags|post-meta|entry-meta|tags-links|cat-links|wpcnt|advert|ads?-|sponsor|comments?-|navigation|nav-links|breadcrumbs?|elementor-share|wp-block-buttons|kk-star|rating|printfriendly|toc_container|ez-toc/);
  // lazy-loaded images: the real address is often in data-src / data-lazy-src
  h = h.replace(/<img\b[^>]*>/gi, t => { let src = attr(t, 'data-lazy-src') || attr(t, 'data-src') || attr(t, 'src'); const alt = attr(t, 'alt'); if (src && !/^data:/.test(src)) { try { src = new URL(src, base + '/').href; } catch {} } return src && !/^data:/.test(src) ? `<img src="${src.replace(/"/g, '&quot;')}" alt="${alt.replace(/"/g, '&quot;')}">` : ''; });
  // every other tag: keep the ones a Substack post can carry, with only the attributes that matter; unwrap the rest
  h = h.replace(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/gi, (m, close, tag, rest) => {
    const t = tag.toLowerCase();
    if (t === 'img') return m;
    if (t === 'i') return `<${close}em>`; if (t === 'b') return `<${close}strong>`;
    if (!BLOCKS.has(t)) return '';   // div, span, section… unwrapped (their text stays)
    if (close) return `</${t}>`;
    const keep = (KEEP[t] || []).map(a => { let v = attr(`<x ${rest}>`, a); if (!v) return ''; if (a === 'href' || a === 'src') { try { v = new URL(v, base + '/').href; } catch {} } return ` ${a}="${v.replace(/"/g, '&quot;')}"`; }).join('');
    return `<${t}${keep}>`;
  });
  h = h.replace(/<iframe src="([^"]+)"[^>]*>\s*<\/iframe>/gi, (m, src) => `<p><a href="${src}">${/youtube|youtu\.be/.test(src) ? 'Watch on YouTube' : /vimeo/.test(src) ? 'Watch on Vimeo' : /soundcloud|spotify|podbean|libsyn|anchor/.test(src) ? 'Listen' : 'Open the embed'}: ${src}</a></p>`);
  h = h.replace(/<a href="([^"]*)">\s*(<img [^>]+>)\s*<\/a>/gi, '$2');
  h = h.replace(/<(p|li|h[1-6]|blockquote|figcaption|em|strong)>(\s|&nbsp;|<br>)*<\/\1>/gi, '');
  h = h.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim();
  return h;
}
export const footnoteCount = html => (String(html).match(/<sup>\s*(<a [^>]*>)?\s*\[?\d+\]?\s*(<\/a>)?\s*<\/sup>/gi) || []).length;

const abs = (u, base) => { if (!u) return ''; try { return new URL(u, base + '/').href; } catch { return u; } };
export function parseArticle(html, { url, slug, categories = [], base = ARCHIVE() } = {}) {
  const ld = fromLd(jsonLd(html));
  const title = ld.title || decode(meta(html, 'og:title')[0] || '').replace(/\s*[|–-]\s*Embodied Philosophy\s*$/i, '') || decode((/<title>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '').replace(/\s*[|–-]\s*Embodied Philosophy\s*$/i, '').trim();
  const authorLink = /href\s*=\s*["'][^"']*\/author\/([^/"']+)\/?["'][^>]*>([\s\S]*?)<\/a>/i.exec(html);
  const author = ld.author || decode(meta(html, 'author')[0] || '') || (authorLink ? plain(authorLink[2]) : '');
  // categories: the article's own (its category-<slug> classes, the structured data's sections); the listings that named it only when
  // the page says nothing (a listing can also show featured posts from other categories)
  const cats = new Set();
  for (const s of ld.sections) { const hit = Object.values(CATEGORY_SLUGS).find(n => n.toLowerCase() === s.toLowerCase()) || (/podcast|chitheads/i.test(s) ? 'Podcast' : ''); if (hit) cats.add(hit); }
  for (const s of meta(html, 'article:section')) { const hit = Object.values(CATEGORY_SLUGS).find(n => n.toLowerCase() === s.toLowerCase()); if (hit) cats.add(hit); }
  const artTag = /<article\b[^>]*>/i.exec(html)?.[0] || /<div\b[^>]*class\s*=\s*["'][^"']*\btype-post\b[^"']*["'][^>]*>/i.exec(html)?.[0] || /<body\b[^>]*>/i.exec(html)?.[0] || '';
  for (const m of attr(artTag, 'class').matchAll(/\bcategory-([a-z0-9-]+)/g)) if (CATEGORY_SLUGS[m[1]]) cats.add(CATEGORY_SLUGS[m[1]]);
  if (!cats.size) for (const c of categories) cats.add(c);
  const tags = new Set([...meta(html, 'article:tag'), ...ld.keywords]);
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["'][^"']*\/tag\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi)) { const t = plain(m[1]); if (t && t.length < 60) tags.add(t.replace(/^#/, '')); }
  if (!tags.size) for (const m of attr(artTag, 'class').matchAll(/\btag-([a-z0-9-]+)/g)) tags.add(titleCase(m[1]));
  const body = cleanBody(bodyOf(html), base);
  const text = plain(body);
  return {
    url, slug, title: title || titleCase(slug), author, author_slug: authorLink ? authorLink[1] : '',
    published: ld.published || meta(html, 'article:published_time')[0] || '', modified: ld.modified || meta(html, 'article:modified_time')[0] || '',
    categories: [...cats], tags: [...tags].slice(0, 20), image_url: abs(ld.image_url || meta(html, 'og:image')[0] || '', base),
    description: ld.description || decode(meta(html, 'og:description')[0] || meta(html, 'description')[0] || ''),
    body_html: body, word_count: wordCount(body), excerpt: text.split(' ').slice(0, 300).join(' '), footnotes: footnoteCount(body),
  };
}

// One batch of the import: read `size` articles from the list, save each. Returns what happened, for the progress line.
export async function importBatch(items, { base = ARCHIVE() } = {}) {
  const out = { saved: 0, added: 0, failed: [] };
  await Promise.all(items.map(async it => {
    try {
      const r = await get(it.url, { timeout: 20000 });
      if (!r.ok) throw new Error(`the page answered ${r.status}`);
      const a = parseArticle(r.text, { url: it.url, slug: it.slug, categories: it.categories, base });
      if (!a.body_html) throw new Error('no article body found on the page');
      const { isNew } = await upsertArchive(a);
      out.saved++; if (isNew) out.added++;
    } catch (e) { out.failed.push({ url: it.url, error: e.message }); }
  }));
  return out;
}
export const finishImport = () => markReposts();

// An outside essay's body, fetched when it is queued (best effort: the editor can paste it instead)
export async function fetchWebBody(link) {
  const r = await get(link, { timeout: 20000 });
  if (!r.ok) throw new Error(`The page answered ${r.status}.`);
  let base = link; try { base = new URL(link).origin; } catch {}
  const body = cleanBody(bodyOf(r.text), base);
  if (wordCount(body) < 150) throw new Error('Couldn’t find the essay on the page (it may be paywalled or built by script). Paste the text into the body instead.');
  return body;
}
