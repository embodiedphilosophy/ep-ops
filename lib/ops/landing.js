// Landing pages edited in Ops (Programs → a program → Landing page; Jake, 9 Dec 2026). Each page is one row of the
// "Site Landing Pages" tab: slug, series (the Ops program), status (draft / live) and content, the page's words, pictures,
// prices and links as JSON in the shape the website's season layout draws (ep-website app/lp/_kit/SeasonPage.js). The
// website reads the row (ep-website lib/lp/content.js): a page with a folder of its own (The Many Faces of Kālī) shows its
// code's content until the row exists, and any other slug is drawn from the row alone (ep-website app/lp/[slug]). A save
// pings the website's refresh, so the page changes on the next visit. The session list is never stored here: the page
// reads it from the program's sessions.
import crypto from 'node:crypto';
import { readPlain, addPlain, updatePlain, createTab, ensureColumns } from './store';
import { readLandingPages } from './landingpages';
import { SITE } from '../siteurl';
import { sharedBySeries } from './sharedpages';

export const LANDING_TAB = 'Site Landing Pages';
const HEAD = ['slug', 'series', 'status', 'content', 'updated_at', 'updated_by', 'published_at', 'link'];
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX = 45000; // a sheet cell holds 50,000 characters

// The sections and their fields, as the form draws them (lists are handled by the form itself)
// Every layout's sections (the season layout's, then Meditation Resolution's), and which layout it is
export const SECTIONS = ['layout', 'meta', 'checkout', 'times', 'hero', 'intro', 'days', 'limbs', 'sessions', 'teachers', 'source', 'quote', 'included', 'join', 'next', 'faq', 'closing', 'upcoming', 'past', 'rhythm', 'pathways', 'tiers', 'faculty', 'pricing', 'pass', 'deeper'];

export const previewToken = slug => process.env.REVALIDATE_SECRET
  ? crypto.createHmac('sha256', process.env.REVALIDATE_SECRET).update(`lp-preview:${slug}`).digest('hex').slice(0, 24) : '';
export const pageUrl = slug => `${SITE}/lp/${slug}`;
export const previewUrl = slug => { const t = previewToken(slug); return t ? `${pageUrl(slug)}?preview=${t}` : ''; };

// status: draft / live (a page made here), linked (a page made elsewhere, connected by its link), unlinked (connection taken off)
export async function landingRows({ fresh = false } = {}) {
  const t = await readPlain(LANDING_TAB, fresh ? {} : { light: true }).catch(() => null);
  return (t?.rows || []).filter(r => r.values.slug && String(r.values.status).toLowerCase() !== 'unlinked').map(r => ({ row: r.row, ...r.values }));
}
const isLinked = r => String(r?.status || '').toLowerCase() === 'linked';

// "Connect an existing page" (Jake, 9 Dec 2026): a program whose landing page was made elsewhere (by hand, on another site) keeps
// its link here, so the card shows it like any other page. Nothing on the website changes.
export async function connectLanding({ series, link }, user) {
  const who = user.name || user.email, url = String(link || '').trim();
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw new Error('Paste the page’s full link, starting with https://');
  let t = await readPlain(LANDING_TAB).catch(() => null);
  if (!t) { await createTab(LANDING_TAB, HEAD, [], { who }); t = await readPlain(LANDING_TAB); }
  else await ensureColumns(LANDING_TAB, ['link']);
  const mine = t.rows.map(r => ({ row: r.row, ...r.values })).filter(r => r.series === series);
  const st = r => String(r.status).toLowerCase();
  if (mine.some(r => !['linked', 'unlinked'].includes(st(r)))) throw new Error('This program already has a page made in Ops. Edit that one instead.');
  const row = mine.find(r => st(r) === 'linked') || mine[0];
  const now = new Date().toISOString();
  if (row) await updatePlain(LANDING_TAB, row.row, { status: 'linked', link: url, updated_at: now, updated_by: who }, { before: { status: row.status }, who });
  else await addPlain(LANDING_TAB, { slug: `linked-${String(series).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`, series, status: 'linked', link: url, updated_at: now, updated_by: who }, { who });
  return url;
}

export async function disconnectLanding(series, user) {
  const row = (await landingRows({ fresh: true })).find(r => r.series === series && isLinked(r));
  if (!row) throw new Error('There’s no connected page to take off.');
  await updatePlain(LANDING_TAB, row.row, { status: 'unlinked', link: '', updated_at: new Date().toISOString(), updated_by: user.name || user.email }, { before: { status: row.status }, who: user.name || user.email });
}

// What the website shows now for a page with a folder of its own (its code's content, or the saved row over it)
export async function siteContent(slug) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return null;
  try {
    const r = await fetch(`${(process.env.SITE_URL || SITE).replace(/\/$/, '')}/api/landing-content?slug=${encodeURIComponent(slug)}`, { cache: 'no-store', headers: { 'x-revalidate-secret': secret }, signal: AbortSignal.timeout(8000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// A new page for a program, started from what the program already knows
export function starter({ name = '', parent = '', sessions = [], teachers = [] }) {
  const n = sessions.length, first = sessions[0], last = sessions.at(-1);
  const wd = first ? new Date(`${first.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) : '';
  const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const year = last ? last.date.slice(0, 4) : '';
  const schedule = !n ? '' : n === 1 ? `${wd}, ${day(first.date)}, ${year}${first.time ? ` · ${first.time}` : ''}`
    : `${n} live sessions · ${wd}s, ${day(first.date)} – ${day(last.date)}, ${year}${first.time ? ` · ${first.time}` : ''}`;
  return {
    meta: { title: `${name} — Embodied Philosophy`, description: '', image: '' },
    checkout: { key: '', url: '' },
    hero: { eyebrow: parent, title: name, subtitle: '', schedule, note: 'Live on Zoom, with recordings of every session.', cta_label: 'Join', cta2_label: n > 1 ? `See the ${n} sessions` : '', cta2_href: '#sessions', image: '', image_alt: '' },
    intro: { eyebrow: '', heading: '', body: '', gallery: [] },
    sessions: { eyebrow: n > 1 ? `The ${n} sessions` : 'The session', heading: '', intro: '' },
    teachers: { eyebrow: 'Your teachers', heading: '', list: teachers.map(t => ({ name: t.name, role: t.role || '', bio: t.bio || '' })) },
    included: { eyebrow: 'What’s included', heading: '', items: [], body: '', image: '', image_alt: '' },
    join: { eyebrow: 'Join', heading: '', plans: [{ name: name, price: '', badge: '', cta_label: 'Join', cta_url: '', features: [] }], note: 'Refund requests within 30 days are honored in full.' },
    faq: { heading: 'Questions', items: [] },
    closing: { mantra: '', heading: '', text: '', cta_label: 'Join', credits: '' },
  };
}

// series → { slug, status, content, saved, folder, url, preview, before } or null (no page for this program yet).
// series is the program's Series, or a single event's ID (Meditation Resolution is one row, E051); slug: the page the program page
// found for it (by its first day) when the page names no series.
export async function landingFor(series, slug = '') {
  const rows = await landingRows({ fresh: true });
  const row = rows.find(r => r.series === series);
  // A page shared by a whole strand (Living Room Lectures): its own words from the website, the saved row over them; always live
  const sh = sharedBySeries(series);
  if (sh) {
    let content = null; try { content = row ? JSON.parse(row.content || '{}') : null; } catch { content = null; }
    const site = await siteContent(sh.slug);
    if (!site?.content && !content) return { slug: sh.slug, status: 'live', content: null, saved: false, folder: true, shared: sh.name, url: sh.url, preview: '', before: '', unreadable: true };
    return { slug: sh.slug, status: 'live', content: { ...(site?.content || {}), ...(content || {}) }, saved: !!row, folder: true, shared: sh.name, url: sh.url, preview: '', before: row?.content || '', updated_at: row?.updated_at, updated_by: row?.updated_by };
  }
  if (row && isLinked(row)) return { linked: true, url: row.link, slug: row.slug, status: 'linked', content: null, saved: true, updated_by: row.updated_by };
  if (row) {
    let content = null; try { content = JSON.parse(row.content || '{}'); } catch { content = null; }
    const folder = (await readLandingPages().catch(() => ({ pages: [] }))).pages.some(p => p.slug === row.slug);
    // A folder page's code fills in any section the row doesn't have yet (the row, read fresh here, wins)
    const site = folder ? await siteContent(row.slug) : null;
    return { slug: row.slug, status: row.status || 'draft', content: { ...(site?.content || {}), ...(content || {}) }, saved: true, folder, url: pageUrl(row.slug), preview: previewUrl(row.slug), before: row.content || '', updated_at: row.updated_at, updated_by: row.updated_by };
  }
  const { pages } = await readLandingPages().catch(() => ({ pages: [] }));
  const p = pages.find(x => x.series === series && x.editable) || (slug && pages.find(x => x.slug === slug && x.editable && !x.series));
  if (!p) return null;
  const site = await siteContent(p.slug);
  if (!site?.content) return { slug: p.slug, status: 'live', content: null, saved: false, folder: true, url: pageUrl(p.slug), preview: '', before: '', unreadable: true };
  return { slug: p.slug, status: 'live', content: site.content, saved: false, folder: true, url: pageUrl(p.slug), preview: previewUrl(p.slug), before: '' };
}

const clean = v => typeof v === 'string' ? v.replace(/\r/g, '').trim() : Array.isArray(v) ? v.map(clean).filter(x => x !== '' && !(x && typeof x === 'object' && !Object.values(x).some(y => String(y ?? '').trim()))) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v;

// Save a page's content. before: the content JSON as the form loaded it ('' for a page not saved yet) → conflict check
export async function saveLanding({ slug, series, content, before = '', status }, user) {
  const who = user.name || user.email;
  if (!SLUG.test(String(slug || ''))) throw new Error('The page address: lowercase letters, numbers and dashes, like many-faces-of-kali');
  const c = clean(Object.fromEntries(SECTIONS.filter(k => content?.[k]).map(k => [k, content[k]])));
  if (!String(c.hero?.title || '').trim()) throw new Error('The page needs a title (the big heading at the top)');
  const json = JSON.stringify(c);
  if (json.length > MAX) throw new Error('The page is too long to save in one go. Shorten a few of the longer passages.');
  let t = await readPlain(LANDING_TAB).catch(() => null);
  if (!t) { await createTab(LANDING_TAB, HEAD, [], { who }); t = await readPlain(LANDING_TAB); }
  const rows = t.rows.filter(r => r.values.slug).map(r => ({ row: r.row, ...r.values }));
  const row = rows.find(r => r.slug === slug);
  if (row && row.series && series && row.series !== series) throw new Error(`/lp/${slug} already belongs to another program. Pick another address.`);
  const now = new Date().toISOString(), live = status === 'live' || (status === undefined && row?.status === 'live');
  const values = { slug, series: series || row?.series || '', content: json, updated_at: now, updated_by: who, ...(status !== undefined ? { status } : {}), ...(live && !row?.published_at ? { published_at: now } : {}) };
  if (row) {
    if (String(row.content || '') !== String(before || '')) { const e = new Error('Someone else saved this page since you opened it. Reload to see their changes, then make yours again.'); e.conflict = true; throw e; }
    await updatePlain(LANDING_TAB, row.row, values, { before: { content: row.content }, who });
  } else {
    if (before) { const e = new Error('This page was taken off since you opened it. Reload and try again.'); e.conflict = true; throw e; }
    if (rows.some(r => r.series === series && series)) throw new Error('This program already has a landing page.');
    await addPlain(LANDING_TAB, { status: status || 'draft', ...values }, { who });
  }
  return { slug, json, status: values.status || row?.status || status || 'draft' };
}

export async function setStatus(slug, status, user) {
  const rows = await landingRows({ fresh: true });
  const row = rows.find(r => r.slug === slug);
  if (!row) throw new Error('Save the page first.');
  const now = new Date().toISOString();
  await updatePlain(LANDING_TAB, row.row, { status, updated_at: now, updated_by: user.name || user.email, ...(status === 'live' && !row.published_at ? { published_at: now } : {}) },
    { before: { status: row.status }, who: user.name || user.email });
}
