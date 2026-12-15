// Tarka's Substack (tarkajournal.com). Substack has no official way to make drafts (its Developer API only reads public profiles),
// so "Push to Substack draft" uses the endpoint Substack's own editor uses (POST /api/v1/drafts), signed in as a Tarka staff account
// whose session cookie is an Ops secret, as the community tools python-substack and substack-mcp do. Drafts stay private until
// an editor publishes them in Substack: Ops never publishes. The endpoint is unofficial and the cookie expires, so every failure
// says what to do, and Copy for Substack (copyHtml) always works.
//
// Env (ep-ops on Vercel): TARKA_SUBSTACK_URL (default https://tarkajournal.substack.com: the publication's substack.com address, where
// the substack.sid cookie is accepted; its custom domain is read.tarkajournal.com, and www.tarkajournal.com is the old WordPress journal,
// not Substack), TARKA_SUBSTACK_SID (the substack.sid cookie of
// the staff account), TARKA_SUBSTACK_USER_ID (that account's numeric Substack user id, for the byline; optional).
import { plain } from './tarka';

export const PUB = () => (process.env.TARKA_SUBSTACK_URL || 'https://tarkajournal.substack.com').replace(/\/+$/, '');
export const connected = () => !!(process.env.TARKA_SUBSTACK_SID || '').trim();
const headers = () => ({ cookie: `substack.sid=${(process.env.TARKA_SUBSTACK_SID || '').trim()}`, 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'EP Ops (Tarka)' });
const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function call(path, { method = 'GET', body, auth = true } = {}) {
  const r = await fetch(PUB() + path, { method, headers: auth ? headers() : { accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000), cache: 'no-store' });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok) {
    const e = new Error(r.status === 401 || r.status === 403 ? 'Substack’s sign-in has expired or was refused. A director can reconnect it in Tarka › Setup.'
      : r.status === 404 ? 'Substack didn’t recognise the request: its draft endpoint may have changed. Use Copy for Substack for now, and ask for a fix.'
      : `Substack answered ${r.status}${j?.error ? `: ${j.error}` : j?.errors?.length ? `: ${j.errors.map(x => `${x.param || ''} ${x.msg || ''}`.trim()).join('; ')}` : ''}. Its endpoint may have changed: use Copy for Substack for now, and ask for a fix.`);
    e.status = r.status; throw e;
  }
  return j ?? text;
}

// Is the sign-in still good? Reads one draft (nothing is written).
export async function checkConnection() {
  if (!connected()) return { ok: false, message: 'Not connected: add TARKA_SUBSTACK_SID to the ep-ops project on Vercel.' };
  try { await call('/api/v1/drafts?filter=draft&limit=1'); return { ok: true, message: `Signed in to ${PUB().replace(/^https?:\/\//, '')}`, at: new Date().toISOString() }; }
  catch (e) { return { ok: false, message: e.message, at: new Date().toISOString() }; }
}

// ---------- the post itself ----------
// The order Substack shows it: the republication note (italic), the body, then the author's bio, and the notes if there are footnotes
export function assemble(p, body) {
  const note = p.note ? `<p><em>${esc(p.note)}</em></p>` : '';
  const bio = p.bio ? `<hr><p><em>${esc(p.bio)}</em></p>` : '';
  return `${note}${endnotes(body)}${bio}`;
}
// WordPress footnotes (<sup> links to a list at the end, or plugin markup) become plain numbered endnotes, which survive the move
export function endnotes(body) {
  let h = String(body || '');
  h = h.replace(/<sup>\s*<a [^>]*>\s*\[?(\d+)\]?\s*<\/a>\s*<\/sup>/gi, '<sup>$1</sup>');
  return h;
}
// Plain HTML to copy and paste into a new Substack draft (Copy for Substack)
export function copyHtml(p, body) {
  return `<h1>${esc(p.title)}</h1>${p.subtitle ? `<h3>${esc(p.subtitle)}</h3>` : ''}${assemble(p, body)}`;
}

// HTML → the document format Substack's editor stores (ProseMirror JSON): paragraphs, headings, quotes, lists, rules, images, and
// text with bold, italic, links, superscript. Anything else becomes its text.
export function toDoc(html) {
  const tokens = [...String(html || '').matchAll(/<(\/?)([a-z0-9]+)\b([^>]*)>|([^<]+)/gi)];
  const root = { type: 'doc', content: [] };
  const stack = [root]; const marks = [];
  const top = () => stack[stack.length - 1];
  const inline = () => {
    const t = top();
    if (t.type === 'paragraph' || t.type === 'heading') return t;
    let parent = t;
    if (t.type === 'bullet_list' || t.type === 'ordered_list') { const li = { type: 'list_item', content: [], _auto: true }; t.content.push(li); stack.push(li); parent = li; }
    const p = { type: 'paragraph', content: [], _auto: true }; parent.content.push(p); stack.push(p); return p;
  };
  const closeAuto = () => { while (top()._auto) stack.pop(); };
  const open = node => { closeAuto(); top().content.push(node); stack.push(node); };
  const close = type => { closeAuto(); for (let i = stack.length - 1; i > 0; i--) if (stack[i].type === type) { stack.length = i; return; } };
  const attrOf = (a, n) => (new RegExp(`${n}="([^"]*)"`).exec(a) || [])[1] || '';
  const unesc = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
  for (const m of tokens) {
    const [, end, tagRaw, attrs, text] = m;
    if (text !== undefined) {
      const t = unesc(text);
      if (!t.trim() && !['paragraph', 'heading'].includes(top().type)) continue;
      const host = inline();
      const node = { type: 'text', text: t };
      if (marks.length) node.marks = marks.map(x => ({ ...x }));
      host.content.push(node);
      continue;
    }
    const tag = tagRaw.toLowerCase();
    if (/^h[1-6]$/.test(tag)) { if (end) close('heading'); else open({ type: 'heading', attrs: { level: Math.min(6, Math.max(2, +tag[1])) }, content: [] }); }
    else if (tag === 'p' || tag === 'figcaption') { if (end) close('paragraph'); else open({ type: 'paragraph', content: [] }); }
    else if (tag === 'blockquote') { if (end) close('blockquote'); else open({ type: 'blockquote', content: [] }); }
    else if (tag === 'ul' || tag === 'ol') { const type = tag === 'ul' ? 'bullet_list' : 'ordered_list'; if (end) close(type); else open({ type, ...(tag === 'ol' ? { attrs: { start: +attrOf(attrs, 'start') || 1 } } : {}), content: [] }); }
    else if (tag === 'li') { if (end) close('list_item'); else open({ type: 'list_item', content: [] }); }
    else if (tag === 'hr') { closeAuto(); if (top().type === 'paragraph') stack.pop(); top().content.push({ type: 'horizontal_rule' }); }
    else if (tag === 'br') { const host = inline(); host.content.push({ type: 'hard_break' }); }
    else if (tag === 'img') {
      const src = unesc(attrOf(attrs, 'src')); if (!src) continue;
      closeAuto(); if (top().type === 'paragraph') stack.pop();
      top().content.push({ type: 'captionedImage', content: [{ type: 'image2', attrs: { src, alt: unesc(attrOf(attrs, 'alt')) || null, fullscreen: false, imageSize: 'normal' } }] });
    }
    else if (['strong', 'em', 'a', 'sup', 'sub', 'code', 'u', 's'].includes(tag)) {
      const type = { strong: 'strong', em: 'em', a: 'link', sup: 'superscript', sub: 'subscript', code: 'code', u: 'underline', s: 'strikethrough' }[tag];
      if (end) { const i = marks.map(x => x.type).lastIndexOf(type); if (i >= 0) marks.splice(i, 1); }
      else marks.push(type === 'link' ? { type, attrs: { href: unesc(attrOf(attrs, 'href')) } } : { type });
    }
  }
  const prune = n => { delete n._auto; if (n.content) n.content = n.content.map(prune).filter(c => !['paragraph', 'heading'].includes(c.type) || c.content.length); return n; };
  return prune(root);
}

// Images in the post are uploaded to Substack (it doesn't show pictures linked from elsewhere). Returns the body with new addresses.
export async function uploadImages(html) {
  const srcs = [...new Set([...String(html).matchAll(/<img src="([^"]+)"/g)].map(m => m[1]))].filter(s => !/substackcdn\.com|substack-post-media/.test(s));
  let out = html; const failed = [];
  for (const src of srcs) {
    try { out = out.split(`src="${src}"`).join(`src="${await uploadImage(src)}"`); } catch (e) { failed.push(src); }
  }
  return { html: out, failed };
}
export async function uploadImage(src) {
  const r = await fetch(src.replace(/&amp;/g, '&'), { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`The image answered ${r.status}`);
  const type = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 12e6) throw new Error('The image is too large');
  const j = await call('/api/v1/image', { method: 'POST', body: { image: `data:${type};base64,${buf.toString('base64')}` } });
  if (!j?.url) throw new Error('Substack didn’t return an image address');
  return j.url;
}

// Make the private draft. Returns { id, edit_url, image_failures }.
export async function createDraft(p, body, { audience = 'everyone' } = {}) {
  if (!connected()) throw new Error('Substack isn’t connected yet. Use Copy for Substack, or ask a director to connect it in Tarka › Setup.');
  const imgs = await uploadImages(assemble(p, body));
  let cover = '';
  if (p.image_url) { try { cover = await uploadImage(p.image_url); } catch {} }
  const uid = +(process.env.TARKA_SUBSTACK_USER_ID || 0);
  const draft = {
    type: 'newsletter', audience: audience === 'paid' ? 'only_paid' : 'everyone',
    draft_title: p.title, draft_subtitle: p.subtitle || '', draft_body: JSON.stringify(toDoc(imgs.html)),
    draft_bylines: uid ? [{ id: uid, is_guest: false }] : [],
    ...(cover ? { cover_image: cover } : {}),
    ...(p.section && /^\d+$/.test(p.section) ? { draft_section_id: +p.section } : {}),
  };
  const j = await call('/api/v1/drafts', { method: 'POST', body: draft });
  if (!j?.id) throw new Error('Substack didn’t say which draft it made. Check the drafts in Substack before trying again.');
  return { id: String(j.id), edit_url: `${PUB()}/publish/post/${j.id}`, image_failures: imgs.failed };
}

// The publication's live posts, newest first (public, no sign-in): what the daily check matches drafts against.
// A Substack draft keeps its id when published, so the id is the match; the title is the fallback for pieces pasted by hand.
// Substack's archive list pages by cursor (no offset, at most 25 a page) and answers { posts, nextCursor }; an older plain list is
// still read, for the test mock.
const ARCHIVE_PAGE = 25;
async function archivePage(cursor) {
  const j = await call(`/api/v1/archive?sort=new&limit=${ARCHIVE_PAGE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { auth: false });
  if (Array.isArray(j)) return { posts: j, next: null };
  return { posts: Array.isArray(j?.posts) ? j.posts : [], next: j?.nextCursor || null };
}
const asPost = x => ({ id: String(x.id), title: x.title || '', subtitle: x.subtitle || '', url: x.canonical_url || `${PUB()}/p/${x.slug}`, date: x.post_date || '' });
async function posts(max) {
  const out = []; let cursor = null;
  while (out.length < max) {
    const { posts: page, next } = await archivePage(cursor);
    out.push(...page.map(asPost));
    if (!next || !page.length) break;
    cursor = next;
  }
  return out.slice(0, max);
}
export async function livePosts(limit = 50) {
  return (await posts(limit)).map(({ subtitle, ...x }) => x);
}
// Every post Tarka has published, newest first, page by page (public, no sign-in). For matching posts that went out before Ops.
export async function allPosts({ max = 3000 } = {}) {
  return posts(max);
}
export const sameTitle = (a, b) => plain(a).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === plain(b).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
