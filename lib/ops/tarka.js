// Tarka › Republishing: past EP articles (imported once from the old site's archive) and outside essays (found by the research
// scan, or added by hand), picked for Tarka's Substack, prepared, sent to Substack as a private draft, and recorded once live.
// Design: the "Tarka Republishing desk" canvas; brief: the "Tarka Republishing desk: design handoff" doc (Dec 2026).
//
// One table, tarka_pieces (made on first use), holds both kinds, so Queue, In Substack and Republished list them together.
// The cleaned body lives in its own column so lists never load 537 bodies; search_text holds title, author and the plain body
// for full-text search. Small settings (the editorial vision, the scan's sources, the last scan) live in tarka_settings.
// Without DATABASE_URL (local tests only) everything lives in memory, so a test run never touches a real database.
import crypto from 'crypto';
import { neon } from '@neondatabase/serverless';

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sqlFn = null;
const sql = () => (sqlFn ||= neon(url()));
export const persistent = () => !!url();
const mem = (globalThis.__epTarka ||= { pieces: new Map(), bodies: new Map(), settings: new Map() });

let ready = null;
function ensure() {
  if (!url()) return Promise.resolve();
  return (ready ||= (async () => {
    const q = sql();
    await q`CREATE TABLE IF NOT EXISTS tarka_pieces (
      id text PRIMARY KEY,
      source text NOT NULL,
      status text NOT NULL,
      data jsonb NOT NULL,
      body_html text NOT NULL DEFAULT '',
      search_text text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`CREATE INDEX IF NOT EXISTS tarka_pieces_status ON tarka_pieces (source, status)`;
    await q`CREATE TABLE IF NOT EXISTS tarka_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`;
  })().catch(e => { ready = null; throw e; }));
}

// ---------- statuses ----------
// Archive articles: Available → Queued → In Substack → Republished (or Not for reuse).
// Outside pieces: New → Shortlisted → Permission asked → Permission granted (or Declined / Dismissed) → Queued → In Substack → Republished.
export const STATUS = {
  available: 'Available', notforreuse: 'Not for reuse',
  new: 'New', shortlisted: 'Shortlisted', asked: 'Permission asked', granted: 'Permission granted', declined: 'Declined', dismissed: 'Dismissed',
  queued: 'Queued', insubstack: 'In Substack', republished: 'Republished',
};
export const ARCHIVE_STATUSES = ['available', 'queued', 'insubstack', 'republished', 'notforreuse'];
export const WEB_STATUSES = ['new', 'shortlisted', 'asked', 'granted', 'declined', 'dismissed'];
export const DISMISS_REASONS = ['Off-topic', 'Too academic', 'Too light', 'Already covered', 'Paywalled', 'Other'];
export const CATEGORIES = ['Yoga Philosophy', 'Dharma Studies', 'MindBody Studies', 'Podcast'];
export const PODCAST = 'Podcast';
export const FOLLOW_UP_DAYS = 14;
// Licences that already allow republishing with credit (no permission needed). Non-commercial ones count: Tarka's Substack posts are
// free to read; if they ever go to paid subscribers only, say so to the author instead (open question in the brief).
export const reuseLicence = l => /\bCC[- ]?BY\b|creative commons|public domain|CC0/i.test(String(l || ''));
export const reuseOk = p => p.source === 'archive' ? true : (p.permission?.reply === 'granted' || reuseLicence(p.licence));

const now = () => new Date().toISOString();
export const idForUrl = (source, u) => (source === 'archive' ? 'a_' : 'w_') + crypto.createHash('sha1').update(normUrl(u)).digest('hex').slice(0, 16);
export function normUrl(u) {
  try { const x = new URL(String(u).trim()); x.hash = ''; x.search = ''; return `${x.host.replace(/^www\./, '')}${x.pathname.replace(/\/+$/, '')}`.toLowerCase(); }
  catch { return String(u || '').trim().toLowerCase(); }
}
export const plain = html => String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(em|strong|a|i|b|span|sup|sub|u|s|code|small|mark)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, '’').replace(/&#8216;|&lsquo;/g, '‘').replace(/&#8220;|&ldquo;/g, '“').replace(/&#8221;|&rdquo;/g, '”')
  .replace(/&#8211;|&ndash;/g, '–').replace(/&#8212;|&mdash;/g, '—').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
export const wordCount = html => { const t = plain(html); return t ? t.split(' ').length : 0; };
const searchText = (d, body) => [d.title, d.author, d.publication, plain(body)].join(' ').toLowerCase();

// ---------- reading and writing ----------
async function rows(where = {}) {
  await ensure();
  if (url()) {
    const r = where.source ? await sql()`SELECT data FROM tarka_pieces WHERE source = ${where.source}` : await sql()`SELECT data FROM tarka_pieces`;
    return r.map(x => x.data);
  }
  return [...mem.pieces.values()].filter(d => !where.source || d.source === where.source);
}
// Every archive article (no bodies), for the passage picker's EP Articles source (lib/ops/passages.js), newest first
export async function archiveArticles() {
  return (await rows({ source: 'archive' })).map(({ history, ...d }) => d).sort((a, b) => String(b.published).localeCompare(String(a.published)));
}
export async function getPiece(id, { body = false } = {}) {
  await ensure();
  let d, b = '';
  if (url()) { const r = (await sql()`SELECT data, body_html FROM tarka_pieces WHERE id = ${id}`)[0]; d = r?.data; b = r?.body_html || ''; }
  else { d = mem.pieces.get(id); b = mem.bodies.get(id) || ''; }
  if (!d) return null;
  return body ? { ...d, body_html: b } : d;
}
// Save a piece. body: undefined leaves the stored body alone.
async function put(d, body) {
  await ensure();
  const data = { ...d, updated_at: now() };
  delete data.body_html;
  if (url()) {
    if (body === undefined) await sql()`INSERT INTO tarka_pieces (id, source, status, data, created_at, updated_at)
      VALUES (${data.id}, ${data.source}, ${data.status}, ${JSON.stringify(data)}::jsonb, ${data.created_at || now()}, now())
      ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, data = EXCLUDED.data, updated_at = now()`;
    else await sql()`INSERT INTO tarka_pieces (id, source, status, data, body_html, search_text, created_at, updated_at)
      VALUES (${data.id}, ${data.source}, ${data.status}, ${JSON.stringify(data)}::jsonb, ${body}, ${searchText(data, body)}, ${data.created_at || now()}, now())
      ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, data = EXCLUDED.data, body_html = EXCLUDED.body_html, search_text = EXCLUDED.search_text, updated_at = now()`;
  } else {
    mem.pieces.set(data.id, data);
    if (body !== undefined) mem.bodies.set(data.id, body);
  }
  return data;
}
// Ids whose title, author or full text contains every word of q
async function textMatches(q, source) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return null;
  await ensure();
  if (url()) {
    const pats = words.map(w => `%${w.replace(/[\\%_]/g, m => '\\' + m)}%`);
    const r = await sql()`SELECT id FROM tarka_pieces WHERE source = ${source} AND search_text LIKE ALL(${pats})`;
    return new Set(r.map(x => x.id));
  }
  const out = new Set();
  for (const d of mem.pieces.values()) if (d.source === source) { const t = searchText(d, mem.bodies.get(d.id) || ''); if (words.every(w => t.includes(w))) out.add(d.id); }
  return out;
}

const log = (d, who, what) => ({ ...d, history: [...(d.history || []), { at: now(), who: who || '', what }] });
async function must(id) { const d = await getPiece(id); if (!d) throw new Error('That piece isn’t here any more. Reload the page.'); return d; }
function need(d, ok, msg) { if (!ok) throw new Error(msg); return d; }

// ---------- settings ----------
export async function getSettings() {
  await ensure();
  const all = url() ? Object.fromEntries((await sql()`SELECT key, value FROM tarka_settings`).map(r => [r.key, r.value])) : Object.fromEntries(mem.settings);
  return { vision: '', sources: [], audience: 'everyone', lastScan: null, lastSync: null, ...all };
}
export async function setSetting(key, value) {
  await ensure();
  if (url()) await sql()`INSERT INTO tarka_settings (key, value, updated_at) VALUES (${key}, ${JSON.stringify(value)}::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  else mem.settings.set(key, value);
  return value;
}
export async function saveSetup({ vision, sources, audience }, who) {
  if (vision !== undefined) await setSetting('vision', String(vision).slice(0, 8000));
  if (sources !== undefined) {
    const list = (Array.isArray(sources) ? sources : String(sources).split('\n')).map(s => String(s).trim()).filter(Boolean).slice(0, 80);
    await setSetting('sources', list);
  }
  if (audience !== undefined) await setSetting('audience', audience === 'paid' ? 'paid' : 'everyone');
  await setSetting('setup_by', { who, at: now() });
  return getSettings();
}

// ---------- the archive import (lib/ops/tarkaimport.js reads the pages; this saves them) ----------
// Upsert one archive article. What staff did with it (status, history, prep, Tarka issue) is kept; what the page says is refreshed.
export async function upsertArchive(a) {
  const id = idForUrl('archive', a.url);
  const old = await getPiece(id);
  const fields = {
    url: a.url, slug: a.slug, title: a.title, author: a.author, author_slug: a.author_slug || '', published: a.published || '', modified: a.modified || '',
    categories: a.categories || [], tags: a.tags || [], image_url: a.image_url || '', description: a.description || '',
    word_count: a.word_count || 0, repost_of: a.repost_of || '', excerpt: a.excerpt || '', footnotes: a.footnotes || 0,
  };
  const d = old ? { ...old, ...fields } : { id, source: 'archive', status: 'available', created_at: now(), history: [{ at: now(), who: '', what: 'Imported from the archive' }], ...fields };
  await put(d, a.body_html || '');
  return { id, isNew: !old };
}
// Archive articles whose address ends in -2, -3…: flag the earlier article with the same address, if there is one
export async function markReposts() {
  const list = await rows({ source: 'archive' });
  const bySlug = new Map(list.map(d => [d.slug, d]));
  let n = 0;
  for (const d of list) {
    const m = /^(.*)-(\d{1,2})$/.exec(d.slug || '');
    const orig = m && bySlug.get(m[1]);
    const want = orig ? orig.id : '';
    if ((d.repost_of || '') !== want) { await put({ ...d, repost_of: want }); n++; }
  }
  return n;
}

// ---------- outside pieces ----------
export async function addWeb(c, who, { found = 'hand' } = {}) {
  const link = String(c.url || '').trim();
  if (!/^https?:\/\//i.test(link)) throw new Error('Give the essay’s web address (starting https://).');
  const id = idForUrl('web', link);
  const old = await getPiece(id);
  if (old) return { piece: old, existed: true };
  const d = {
    id, source: 'web', status: 'new', created_at: now(), found_at: now(), found_by: found === 'scan' ? 'scan' : who,
    url: link, title: String(c.title || '').trim() || link, author: String(c.author || '').trim(), publication: String(c.publication || '').trim(),
    published: String(c.date || c.published || '').trim(), summary: String(c.summary || '').trim(), licence: String(c.licence || '').trim(),
    fit_score: Number.isFinite(+c.fit_score) && c.fit_score !== '' && c.fit_score != null ? Math.max(0, Math.min(100, Math.round(+c.fit_score))) : null,
    fit_reason: String(c.fit_reason || '').trim(), topics: (c.topics || []).map(String).slice(0, 6), contact: String(c.contact || '').trim(), image_url: String(c.image_url || '').trim(),
    history: [{ at: now(), who: found === 'scan' ? 'Research scan' : who, what: found === 'scan' ? 'Found by the research scan' : 'Added by hand' }],
  };
  return { piece: await put(d, ''), existed: false };
}

// ---------- actions ----------
const monthYear = iso => { const t = Date.parse(String(iso || '').slice(0, 10) + 'T12:00:00Z'); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''; };
export function defaultNote(d) {
  if (d.source === 'archive') return `This essay was first published by Embodied Philosophy${monthYear(d.published) ? ` in ${monthYear(d.published)}` : ''}.`;
  return `Republished with permission from ${d.publication || 'the author'}${d.published ? `, where it first appeared${monthYear(d.published) ? ` in ${monthYear(d.published)}` : ''}` : ''}.`;
}
export const CHECKS = [
  ['cleaned', 'Body cleaned', 'Read through: no leftover site markup, footnotes in order'],
  ['images', 'Images checked', 'They are uploaded to Substack when the draft is made'],
  ['credit', 'Credit line in', 'The republication note at the top'],
  ['permission', 'Permission on file', 'Outside pieces only'],
  ['told', 'Author told', 'A note to the author before it runs'],
];
export const checksFor = d => CHECKS.filter(([k]) => k !== 'permission' || d.source === 'web');
export function checklist(d) {
  return checksFor(d).map(([key, label, sub]) => ({ key, label, sub, done: key === 'permission' ? reuseOk(d) : !!d.prep?.checks?.[key] }));
}

export async function queue(id, who, { editor = '', planned_date = '' } = {}) {
  const d = await must(id);
  need(d, d.source === 'archive' ? d.status === 'available' : d.status === 'granted' || (reuseLicence(d.licence) && ['new', 'shortlisted', 'asked'].includes(d.status)),
    d.source === 'archive' ? 'Only an available article can be queued.' : 'An outside piece can be queued once the author says yes, or when its licence allows reuse.');
  const full = await getPiece(id, { body: true });
  const prep = d.prep || { title: d.title, subtitle: '', note: defaultNote(d), bio: '', section: '', image_url: d.image_url || '', checks: {} };
  const out = log({ ...d, status: 'queued', was: d.status, editor: editor || who, planned_date, queued_at: now(), prep }, who, 'Added to the queue');
  // An outside piece's body is fetched when it is queued (lib/ops/tarkaimport.js fetchWebBody), unless someone already pasted one
  return put(out, full.body_html ? undefined : '');
}
export async function unqueue(id, who) {
  const d = await must(id);
  need(d, d.status === 'queued', 'Only a queued piece can go back.');
  return put(log({ ...d, status: d.was && d.was !== 'queued' ? d.was : (d.source === 'archive' ? 'available' : 'granted') }, who, 'Taken out of the queue'));
}
export async function notForReuse(id, who, reason) {
  const d = await must(id);
  need(d, d.source === 'archive' && ['available', 'notforreuse'].includes(d.status), 'Only an available archive article can be marked.');
  if (!String(reason || '').trim()) throw new Error('Say why, so the next person knows.');
  return put(log({ ...d, status: 'notforreuse', not_for_reuse: String(reason).trim() }, who, `Marked not for reuse: ${String(reason).trim()}`));
}
export async function restore(id, who) {
  const d = await must(id);
  const back = d.status === 'notforreuse' ? 'available' : d.status === 'dismissed' || d.status === 'declined' ? 'new' : null;
  need(d, back, 'Nothing to bring back.');
  return put(log({ ...d, status: back, not_for_reuse: '', dismissed: null }, who, 'Brought back'));
}
export async function setTarkaIssue(id, who, issue) {
  const d = await must(id);
  return put(log({ ...d, tarka_issue: String(issue || '').trim() }, who, issue ? `First ran in Tarka: ${issue}` : 'Tarka issue cleared'));
}
export async function shortlist(id, who) {
  const d = await must(id);
  need(d, d.status === 'new', 'Only a new piece can be shortlisted.');
  return put(log({ ...d, status: 'shortlisted' }, who, 'Shortlisted'));
}
export async function dismiss(id, who, reason, note = '') {
  const d = await must(id);
  need(d, d.source === 'web' && ['new', 'shortlisted'].includes(d.status), 'Only a new or shortlisted piece can be dismissed.');
  if (!DISMISS_REASONS.includes(reason)) throw new Error('Pick a reason: the scan learns from it.');
  return put(log({ ...d, status: 'dismissed', dismissed: { reason, note: String(note || '').trim(), at: now(), by: who } }, who, `Dismissed: ${reason}${note ? ` (${note})` : ''}`));
}
// The permission email: written here, sent by the person from their own mail (a mailto link), logged on the piece
export function permissionEmail(d, { from = '', audience = 'everyone' } = {}) {
  const subject = `Republishing “${d.title}” in Tarka`;
  const body = [
    `Dear ${d.author ? d.author.split(/\s+/)[0] : 'author'},`, '',
    `I’m writing from Tarka, the journal of contemplative philosophy published by Embodied Philosophy. We read your essay “${d.title}”${d.publication ? ` in ${d.publication}` : ''} and would love to republish it on Tarka’s Substack (tarkajournal.com)${audience === 'paid' ? ', for our paid subscribers' : ', free to read'}.`, '',
    `It would run in full, with a note at the top saying where it first appeared and a link back to the original, and your name and a short bio of your choosing. You keep all rights to your work; this is a one-time, non-exclusive permission, and we’re happy to take it down at any time if you ask.`, '',
    'Would you be open to this? A simple yes by reply is all we need.', '',
    'With thanks,', from || 'The Tarka team',
  ].join('\n');
  return { to: d.contact && /@/.test(d.contact) ? d.contact.replace(/^mailto:/i, '') : '', subject, body };
}
export async function askPermission(id, who, { contact = '' } = {}) {
  const d = await must(id);
  need(d, d.source === 'web' && ['new', 'shortlisted', 'asked'].includes(d.status), 'Permission can be asked for a new or shortlisted outside piece.');
  const permission = { ...(d.permission || {}), contact: String(contact || d.contact || '').trim(), asked_at: now(), asked_by: who, reply: '' };
  return put(log({ ...d, status: 'asked', permission, contact: permission.contact || d.contact }, who, `Asked the author for permission${permission.contact ? ` (${permission.contact})` : ''}`));
}
export async function logReply(id, who, { reply, note = '', proof = '' }) {
  const d = await must(id);
  need(d, d.source === 'web' && ['asked', 'shortlisted', 'new', 'declined', 'granted'].includes(d.status), 'This piece isn’t waiting on a reply.');
  if (!['granted', 'declined', 'followed-up'].includes(reply)) throw new Error('Unknown reply.');
  if (reply === 'granted' && !String(proof || note).trim()) throw new Error('Paste the author’s written yes (or a link to it), so it’s on file.');
  const permission = { ...(d.permission || {}) };
  if (reply === 'followed-up') { permission.followed_up_at = now(); return put(log({ ...d, permission }, who, 'Followed up with the author')); }
  Object.assign(permission, { reply, replied_at: now(), note: String(note || '').trim(), proof: String(proof || '').trim(), logged_by: who });
  return put(log({ ...d, status: reply === 'granted' ? 'granted' : 'declined', permission }, who, reply === 'granted' ? 'Author said yes' : 'Author said no'));
}
export const waitingTooLong = (d, today = Date.now()) => d.status === 'asked' && d.permission?.asked_at
  && (today - Date.parse(d.permission.followed_up_at || d.permission.asked_at)) / 864e5 >= FOLLOW_UP_DAYS;

const PREP = ['title', 'subtitle', 'note', 'bio', 'section', 'image_url'];
export async function savePrep(id, who, { prep = {}, body_html, editor, planned_date, before }) {
  const d = await must(id);
  need(d, d.status === 'queued', 'Only a queued piece can be prepared.');
  if (before && before !== d.updated_at) throw new Error('Someone else saved this piece a moment ago. Reload to see their changes, then make yours again.');
  const p = { ...(d.prep || {}) };
  for (const k of PREP) if (prep[k] !== undefined) p[k] = String(prep[k]).slice(0, k === 'bio' || k === 'note' ? 2000 : 400);
  if (prep.checks) p.checks = Object.fromEntries(CHECKS.map(([k]) => [k, !!(prep.checks[k] ?? p.checks?.[k])]));
  if (!String(p.title || '').trim()) throw new Error('The Substack title can’t be empty.');
  const out = { ...d, prep: p, ...(editor !== undefined ? { editor } : {}), ...(planned_date !== undefined ? { planned_date } : {}) };
  const changed = body_html !== undefined ? 'Prepared (body edited)' : 'Prepared';
  const last = (d.history || []).at(-1);
  // one history line per editing spell, not per save
  const hist = last && last.who === who && last.what.startsWith('Prepared') && Date.now() - Date.parse(last.at) < 30 * 60e3 ? { ...out, history: [...d.history.slice(0, -1), { ...last, at: now(), what: changed }] } : log(out, who, changed);
  const saved = await put(hist, body_html === undefined ? undefined : String(body_html));
  if (body_html !== undefined && url()) await sql()`UPDATE tarka_pieces SET search_text = ${searchText(saved, String(body_html))} WHERE id = ${id}`;
  return saved;
}
export async function setBody(id, body_html) { const d = await must(id); return put(d, String(body_html || '')); }
export async function markPushed(id, who, draft) {
  const d = await must(id);
  return put(log({ ...d, status: 'insubstack', substack_draft_id: String(draft.id), substack_edit_url: draft.edit_url, pushed_at: now(), pushed_by: who, push_error: null }, who, 'Sent to Substack as a draft'));
}
export async function markPushFailed(id, who, message) {
  const d = await must(id);
  return put(log({ ...d, push_error: { message, at: now(), by: who } }, who, `Push to Substack failed: ${message}`));
}
export async function markCopied(id, who) { const d = await must(id); return put(log(d, who, 'Copied for Substack')); }
// Pasted by hand (after Copy for Substack): the editor gives the draft's address, or Ops finds it when it goes live
export async function markInSubstack(id, who, link = '') {
  const d = await must(id);
  need(d, d.status === 'queued', 'Only a queued piece can be marked as in Substack.');
  const m = /\/publish\/post\/(\d+)/.exec(link || '');
  return put(log({ ...d, status: 'insubstack', substack_draft_id: m ? m[1] : '', substack_edit_url: link || '', pushed_at: now(), pushed_by: who, by_hand: true, push_error: null }, who, 'Pasted into Substack by hand'));
}
export async function backToQueue(id, who) {
  const d = await must(id);
  need(d, d.status === 'insubstack', 'Only a piece in Substack can go back to the queue.');
  return put(log({ ...d, status: 'queued', substack_draft_id: '', substack_edit_url: '' }, who, 'Back to the queue (the Substack draft was deleted)'));
}
export async function markLive(id, post, who = 'Daily Substack check') {
  const d = await must(id);
  return put(log({ ...d, status: 'republished', substack_url: post.url, published_at: post.date || now(), substack_post_id: String(post.id || d.substack_draft_id || '') }, who, 'Went live on Substack'));
}

// ---------- posts already on Substack before Ops (lib/ops/tarkamatch.js finds them) ----------
export const allPieces = () => rows();
// A person confirms that an archive article already ran on Tarka's Substack: it becomes Republished with that post's link and date
export async function confirmPastPost(id, who, post) {
  const d = await must(id);
  need(d, d.source === 'archive' && d.status !== 'republished', 'That article is already marked as republished.');
  return put(log({ ...d, status: 'republished', substack_url: post.url, published_at: post.date || now(), substack_post_id: String(post.id), editor: d.editor || '', matched_past: true }, who,
    `Matched to “${post.title}”, already on Tarka’s Substack`));
}

// ---------- the lists each view shows ----------
const yearOf = d => String(d.published || '').slice(0, 4);
const facet = (list, f) => { const m = new Map(); for (const d of list) for (const v of [].concat(f(d) || [])) if (v) m.set(v, (m.get(v) || 0) + 1); return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || String(a.name).localeCompare(b.name)); };
const strip = d => { const { history, ...rest } = d; return rest; };
const by = {
  fit: (a, b) => (b.fit_score ?? -1) - (a.fit_score ?? -1) || String(b.published).localeCompare(String(a.published)),
  newest: (a, b) => String(b.published).localeCompare(String(a.published)), oldest: (a, b) => String(a.published).localeCompare(String(b.published)),
  longest: (a, b) => (b.word_count || 0) - (a.word_count || 0), found: (a, b) => String(b.found_at).localeCompare(String(a.found_at)),
  planned: (a, b) => (String(a.planned_date || '9999') + a.queued_at).localeCompare(String(b.planned_date || '9999') + b.queued_at),
  pushed: (a, b) => String(b.pushed_at).localeCompare(String(a.pushed_at)), live: (a, b) => String(b.published_at).localeCompare(String(a.published_at)),
};
const list = (v, all) => [].concat(v || []).flatMap(x => String(x).split(',')).filter(Boolean).filter(x => !all || all.includes(x));

// Archive: filters run on all articles on the server, with counts. f = { q, status[], category[], author, tag, year, issue, image, sort, offset }
export async function archiveView(f = {}) {
  const all = await rows({ source: 'archive' });
  const status = list(f.status, ARCHIVE_STATUSES); const statuses = status.length ? status : ['available', 'queued', 'insubstack'];
  const cats = list(f.category, CATEGORIES); const catSet = cats.length ? cats : CATEGORIES.filter(c => c !== PODCAST);
  const hits = await textMatches(f.q, 'archive');
  const keep = (d, skip) => (skip === 'status' || statuses.includes(d.status))
    && (skip === 'category' || !d.categories?.length || d.categories.some(c => catSet.includes(c)))
    && (!hits || hits.has(d.id)) && (!f.author || d.author === f.author) && (!f.tag || d.tags?.includes(f.tag)) && (!f.year || yearOf(d) === f.year)
    && (!f.issue || (f.issue === 'any' ? !!d.tarka_issue : d.tarka_issue === f.issue)) && (skip === 'image' || !f.image || (f.image === 'yes' ? !!d.image_url : !d.image_url));
  const shown = all.filter(d => keep(d)).sort(by[f.sort] || (all.some(d => d.fit_score != null) ? by.fit : by.newest));
  const off = Math.max(0, +f.offset || 0);
  return {
    total: all.length, count: shown.length, rows: shown.slice(off, off + 50).map(strip), offset: off,
    facets: {
      status: ARCHIVE_STATUSES.map(s => ({ name: s, label: STATUS[s], n: all.filter(d => d.status === s && keep(d, 'status')).length })),
      category: CATEGORIES.map(c => ({ name: c, n: all.filter(d => d.categories?.includes(c) && keep(d, 'category')).length })),
      author: facet(all, d => d.author), tag: facet(all, d => d.tags), year: facet(all, yearOf).sort((a, b) => b.name.localeCompare(a.name)),
      issue: facet(all, d => d.tarka_issue), image: { yes: all.filter(d => d.image_url && keep(d, 'image')).length, no: all.filter(d => !d.image_url && keep(d, 'image')).length },
    },
    defaults: { status: statuses, category: catSet },
  };
}
export async function discoverView(f = {}) {
  const all = await rows({ source: 'web' });
  const status = list(f.status, WEB_STATUSES); const statuses = status.length ? status : ['new', 'shortlisted', 'asked', 'granted'];
  const hits = await textMatches(f.q, 'web');
  const min = +f.min || 0;
  const keep = (d, skip) => (skip === 'status' || statuses.includes(d.status)) && (!hits || hits.has(d.id)) && (!min || (d.fit_score ?? 0) >= min)
    && (!f.topic || d.topics?.includes(f.topic)) && (!f.publication || d.publication === f.publication)
    && (!f.licence || (f.licence === 'reuse' ? reuseLicence(d.licence) : f.licence === 'none' ? !d.licence : true))
    && (!f.found || Date.now() - Date.parse(d.found_at) <= (+f.found) * 864e5);
  const shown = all.filter(d => keep(d)).sort(f.sort === 'found' ? by.found : by.fit);
  const s = await getSettings();
  return {
    total: all.length, count: shown.length, rows: shown.slice(0, 120).map(d => ({ ...strip(d), late: waitingTooLong(d) })),
    facets: {
      status: WEB_STATUSES.map(x => ({ name: x, label: STATUS[x], n: all.filter(d => d.status === x && keep(d, 'status')).length })),
      topic: facet(all, d => d.topics), publication: facet(all, d => d.publication),
    },
    scan: s.lastScan, newSince: s.lastScan ? all.filter(d => d.found_by === 'scan' && d.found_at >= s.lastScan.at && d.status === 'new').length : 0,
    sources: s.sources.length, hasVision: !!String(s.vision).trim(), defaults: { status: statuses },
  };
}
export async function pipeline(status) {
  const all = (await rows()).filter(d => d.status === status);
  return all.sort(status === 'queued' ? by.planned : status === 'insubstack' ? by.pushed : by.live).map(d => ({ ...strip(d), checklist: checklist(d) }));
}
export async function counts() {
  const all = await rows();
  const c = Object.fromEntries(Object.keys(STATUS).map(k => [k, 0]));
  for (const d of all) c[d.status] = (c[d.status] || 0) + 1;
  const month = new Date().toISOString().slice(0, 7);
  return {
    ...c, archive: all.filter(d => d.source === 'archive').length, web: all.filter(d => d.source === 'web').length,
    newWeb: c.new, liveThisMonth: all.filter(d => d.status === 'republished' && String(d.published_at).startsWith(month)).length,
    plannedThisMonth: all.filter(d => ['queued', 'insubstack'].includes(d.status) && String(d.planned_date).startsWith(month)).length,
    republishedArchive: all.filter(d => d.status === 'republished' && d.source === 'archive').length,
    republishedWeb: all.filter(d => d.status === 'republished' && d.source === 'web').length,
  };
}
export async function knownUrls() { return new Set((await rows()).map(d => normUrl(d.url))); }
export async function dismissedSummary() {
  return (await rows({ source: 'web' })).filter(d => d.status === 'dismissed' && d.dismissed).slice(-60).map(d => ({ title: d.title, publication: d.publication, reason: d.dismissed.reason, note: d.dismissed.note }));
}
export async function strongestArchive(n = 8) {
  return (await rows({ source: 'archive' })).filter(d => d.status === 'republished' || d.tarka_issue).slice(0, n).map(d => ({ title: d.title, author: d.author }));
}
