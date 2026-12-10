import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSite } from '@/lib/ops/nav';
import { readPlain } from '@/lib/ops/store';
import { loadCalendar } from '@/lib/calendar';
import { refreshSite } from '@/lib/ops/refresh';
import { sharedBySeries } from '@/lib/ops/sharedpages';
import { landingFor, saveLanding, setStatus, starter, landingRows, previewUrl, pageUrl, SLUG, connectLanding, disconnectLanding } from '@/lib/ops/landing';
import { readLandingPages } from '@/lib/ops/landingpages';
import { namesOf } from '@/lib/ops/teacheremails';
import { draftPage, libraryImages } from '@/lib/ops/lpbuild';

// Programs → a program → Landing page (app/ops/programs/LandingEditor.js, lib/ops/landing.js)
export const dynamic = 'force-dynamic';
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const lower = s => String(s || '').trim().toLowerCase();

async function editor() {
  const user = await currentUser();
  if (!user) return [null, fail('Please sign in again', 401)];
  if (!canEditSite(user)) return [null, fail('Only Jacob, Irene and Floss can change landing pages', 403)];
  return [user];
}

// What a new page starts with: the program's name, dates and teachers (with their bios from the Teachers tab)
async function starterFor(series) {
  const cal = (await loadCalendar().catch(() => [])).filter(e => (e.series === series || e.sched_id === series) && !/cancel/i.test(e.status || '')).sort((a, b) => a.date.localeCompare(b.date));
  const name = cal[0]?.program_name || String(cal[0]?.title || '').split(':')[0].trim() || series;
  const parent = cal[0]?.parent_program || cal[0]?.host || '';
  const names = [...new Set(cal.flatMap(e => namesOf(e.teachers)))];
  const profiles = (await readPlain('Teachers', { light: true }).catch(() => ({ rows: [] }))).rows.map(r => r.values);
  const teachers = names.map(n => { const p = profiles.find(x => lower(x.name) === lower(n) || lower(x.preferred_name) === lower(n)) || {}; return { name: n, role: p.title || p.role || '', bio: p.bio || '' }; });
  const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return { slug, content: starter({ name, parent, sessions: cal.map(e => ({ date: e.date, time: e.time })), teachers }) };
}

// GET ?series= → { page } (the page and what it shows now) or { page: null, start: { slug, content } }
export async function GET(req) {
  const [user, denied] = await editor(); if (!user) return denied;
  const sp = new URL(req.url).searchParams, series = sp.get('series') || '', hint = sp.get('slug') || '';
  // The builder's picture picker: the Image Library, best match first
  if (sp.has('images')) return NextResponse.json({ images: await libraryImages(sp.get('images') || '').catch(() => []) });
  if (!series) return fail('Which program?');
  try {
    const page = await landingFor(series, hint);
    if (page) return NextResponse.json({ page });
    return NextResponse.json({ page: null, start: await starterFor(series) });
  } catch (e) { console.error('Landing page read failed', e.message); return fail('Couldn’t read the landing page just now. Try again shortly.', 502); }
}

// POST { action: 'save', series, slug, content, before }   the words, pictures, prices and links (a new page starts as a draft)
//      { action: 'publish' | 'unpublish', series, slug }  live for everyone / back to a draft
export async function POST(req) {
  const [user, denied] = await editor(); if (!user) return denied;
  const b = await req.json().catch(() => ({}));
  const slug = String(b.slug || '').trim(), series = String(b.series || '').trim();
  try {
    // Build: draft a new page from the program, its kind, pricing, pictures and notes, saved as a draft (lib/ops/lpbuild.js)
    if (['build', 'connect', 'disconnect', 'publish', 'unpublish'].includes(b.action) && sharedBySeries(series)) return fail(`${sharedBySeries(series).name} has one page for all of them, already live. Edit its words instead.`);
    if (b.action === 'build') {
      if (!series) return fail('Which program?');
      if (!SLUG.test(slug)) return fail('The page address: lowercase letters, numbers and dashes, like many-faces-of-kali');
      const has = (await landingRows({ fresh: true })).find(r => r.series === series);
      if (has) return fail(String(has.status).toLowerCase() === 'linked' ? 'This program is connected to a page made elsewhere. Take that link off first.' : 'This program already has a landing page. Edit it instead.');
      const taken = (await readLandingPages().catch(() => ({ pages: [] }))).pages.find(p => p.slug === slug);
      if (taken || (await landingRows({ fresh: true })).some(r => r.slug === slug)) return fail(`The website already has a page at /lp/${slug}. Pick another address.`);
      const p = b.pricing || {}, kind = ['free', 'fixed', 'plan', 'pwyc'].includes(p.kind) ? p.kind : '';
      if (!kind) return fail('Choose how it’s priced');
      if ((kind === 'fixed' || kind === 'plan') && !String(p.amount || '').replace(/[^0-9.]/g, '')) return fail('The price, please');
      if (kind !== 'free' && p.checkout && !/^https:\/\//.test(p.checkout)) return fail('The checkout link should start with https://');
      const d = await draftPage({ owner: series, type: b.type, pricing: { ...p, kind }, pictures: b.pictures || {}, notes: b.notes || '' });
      const r = await saveLanding({ slug, series, content: d.content, before: '', status: 'draft' }, user);
      refreshSite();
      return NextResponse.json({ ok: true, slug, before: r.json, preview: previewUrl(slug), url: pageUrl(slug), drafted: d.drafted,
        message: d.drafted ? 'Drafted from the program. Read it through, change anything, then preview and publish.' : d.note });
    }
    // A page made elsewhere, connected by its link (or taken off again)
    if (b.action === 'connect') {
      if (!series) return fail('Which program?');
      const url = await connectLanding({ series, link: b.link }, user);
      refreshSite();
      return NextResponse.json({ ok: true, url, message: 'Connected. The card now links to that page.' });
    }
    if (b.action === 'disconnect') {
      if (!series) return fail('Which program?');
      await disconnectLanding(series, user);
      refreshSite();
      return NextResponse.json({ ok: true, message: 'Taken off. You can connect another page or build one here.' });
    }
    // A picture for the page, stored with the site's other pictures (Vercel Blob) → its link
    if (b.action === 'upload') {
      if (!process.env.BLOB_READ_WRITE_TOKEN) return fail('Picture storage isn’t connected here.', 503);
      const m = String(b.data || '').match(/^data:(image\/(jpeg|png|webp));base64,(.+)$/);
      if (!m) return fail('Send a JPEG, PNG or WebP picture');
      const bytes = Buffer.from(m[3], 'base64');
      if (bytes.length > 8_000_000) return fail('Pictures up to 8 MB, please');
      const { put } = await import('@vercel/blob');
      const blob = await put(`lp/${SLUG.test(slug) ? slug : 'new'}/${Date.now().toString(36)}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`, bytes, { access: 'public', contentType: m[1] });
      return NextResponse.json({ ok: true, url: blob.url });
    }
    if (b.action === 'save') {
      if (!series) return fail('Which program?');
      // A page shared by a whole strand (Living Room Lectures): its one address, always live
      const sh = sharedBySeries(series);
      if (sh) {
        if (slug !== sh.slug) return fail('This page’s address can’t be changed here.');
        const r = await saveLanding({ slug, series, content: { ...b.content, layout: b.content?.layout || (sh.slug === 'wisdom-school' ? 'school' : 'lrl') }, before: b.before || '', status: 'live' }, user);
        refreshSite();
        return NextResponse.json({ ok: true, before: r.json, status: 'live', url: sh.url, message: `Saved. ${sh.url.replace(/^https?:\/\/(www\.)?/, '')} shows the change on its next visit.` });
      }
      if (!SLUG.test(slug)) return fail('The page address: lowercase letters, numbers and dashes, like many-faces-of-kali');
      // A new address mustn't be a page the website already has (unless it's this program's own editable page)
      const mine = (await landingRows({ fresh: true })).find(r => r.series === series);
      if (!mine) {
        const taken = (await readLandingPages().catch(() => ({ pages: [] }))).pages.find(p => p.slug === slug);
        if (taken && !(taken.editable && (taken.series === series || (!taken.series && b.claim === slug)))) return fail(`The website already has a page at /lp/${slug}. Pick another address.`);
      } else if (mine.slug !== slug) return fail('This program’s page already has an address; it can’t be changed here.');
      const folder = !mine && (await readLandingPages().catch(() => ({ pages: [] }))).pages.some(p => p.slug === slug);
      const r = await saveLanding({ slug, series, content: b.content, before: b.before || '', status: !mine && folder ? 'live' : undefined }, user);
      refreshSite();
      const live = r.status === 'live';
      return NextResponse.json({ ok: true, before: r.json, status: r.status, url: pageUrl(slug), preview: previewUrl(slug),
        message: live ? 'Saved. The landing page shows the change on its next visit.' : 'Saved as a draft. Open the preview to see it; publish when it’s ready.' });
    }
    if (b.action === 'publish' || b.action === 'unpublish') {
      const row = (await landingRows({ fresh: true })).find(r => r.slug === slug && r.series === series);
      if (!row) return fail('Save the page first.');
      await setStatus(slug, b.action === 'publish' ? 'live' : 'draft', user);
      refreshSite();
      return NextResponse.json({ ok: true, status: b.action === 'publish' ? 'live' : 'draft',
        message: b.action === 'publish' ? `Published: ${pageUrl(slug)} is live.` : 'Back to a draft: only the preview link shows it now.' });
    }
    return fail('Unknown action');
  } catch (e) {
    if (e.conflict) return fail(e.message, 409);
    console.error('Landing page save failed', b.action, e.message);
    return fail(/^Sheets|^Google/.test(e.message) ? 'Couldn’t save just now. Try again shortly.' : e.message, /^Sheets|^Google/.test(e.message) ? 502 : 400);
  }
}
