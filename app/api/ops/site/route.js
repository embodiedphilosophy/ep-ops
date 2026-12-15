import { NextResponse } from 'next/server';
import { makeBookingPage } from '@/lib/ops/mentorpage';
import { refreshSite } from '@/lib/ops/refresh';
import { currentUser } from '@/lib/ops/auth';
import { isStaff, canEditSite, isDirectorOrGM, canAds } from '@/lib/ops/nav';
import { checkCampaign } from '@/lib/ops/adscalendar';
import { ensureColumns, createTab } from '@/lib/ops/store';
import { readPlain, updatePlain, addPlain, removePlain, ConflictError } from '@/lib/ops/store';
import { tableOf, typeOf, checkCell, OLD_SITE_SHEET } from '@/lib/ops/sitetables';
import { copyTab } from '@/lib/google';
import { revalidateTag } from 'next/cache';
import { TEAM_TAG } from '@/lib/calendar';

export const dynamic = 'force-dynamic';

// Website tabs: staff can look, the three editors can save. Settings tabs: directors only.
// 'lead' tables (the standing duties) are for whoever leads: directors and the general manager / interim lead.
// The ads schedule (scope 'ads'): directors and the Ads role.
const canSee = (t, u) => t.scope === 'ads' ? canAds(u) : t.scope === 'admin' ? !!u?.director : t.scope === 'lead' ? isDirectorOrGM(u) : isStaff(u);
const canSave = (t, u) => t.scope === 'ads' ? canAds(u) : t.scope === 'admin' ? !!u?.director : t.scope === 'lead' ? isDirectorOrGM(u) : canEditSite(u);

// GET ?tab=links → the tab's rows (columns the dashboard needs are listed even before the tab has them)
export async function GET(req) {
  const user = await currentUser();
  const t = tableOf(new URL(req.url).searchParams.get('tab'));
  if (!t) return NextResponse.json({ error: 'Unknown tab' }, { status: 400 });
  if (!canSee(t, user)) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  try {
    const data = await readPlain(t.title, { light: true });
    const head = [...data.head, ...(t.columns || []).filter(c => !data.head.some(h => h.toLowerCase() === c.toLowerCase()))];
    return NextResponse.json({ ...data, head, canEdit: canSave(t, user) });
  }
  catch (e) {
    const missing = /\(400\)|: 400/.test(e.message);
    return NextResponse.json({ error: missing ? `The "${t.title}" tab isn’t in the calendar sheet yet.` : 'Couldn’t read the sheet. Try again shortly.', missing, canCreate: missing && !!t.create && canSave(t, user), canImport: missing && !!t.importFrom && canSave(t, user) }, { status: missing ? 404 : 502 });
  }
}

// POST { tab, row (omit to add a row), changes: { column: value }, before: { column: value } (the whole row as shown) }
//      { tab, create: true } makes a missing settings tab with its headers
//      { tab, import: true } copies a website tab over from the old EP Website sheet (once)
//      { tab, row, remove: true, before } empties a row (tabs that take new rows only); nothing outside the sheet changes
export async function POST(req) {
  const user = await currentUser();
  const { tab, row, changes = {}, before = {}, create, remove, import: body_import } = await req.json().catch(() => ({}));
  const t = tableOf(tab);
  if (!t) return NextResponse.json({ error: 'Unknown tab' }, { status: 400 });
  if (!canSave(t, user)) return NextResponse.json({ error: t.scope === 'ads' ? 'Only directors and the Ads role can change the ads schedule' : t.scope === 'admin' ? 'Only directors can change settings' : t.scope === 'lead' ? 'Only directors and the person leading can change this' : 'Only Jacob, Irene and Floss can edit the website' }, { status: 403 });
  if (body_import) {
    if (!t.importFrom) return NextResponse.json({ error: 'Nothing to bring over for this tab' }, { status: 400 });
    try {
      await readPlain(t.title).then(() => { throw new Error(`"${t.title}" is already in the calendar sheet`); }, () => {});
      await copyTab(OLD_SITE_SHEET, t.importFrom, process.env.CALENDAR_SHEET_ID, t.title);
      refreshSite();
      return NextResponse.json({ ok: true });
    } catch (e) { return NextResponse.json({ error: /403/.test(e.message) ? 'The old EP Website sheet isn’t shared with the website.' : e.message }, { status: 502 }); }
  }
  if (create) {
    if (!t.create) return NextResponse.json({ error: 'This tab can’t be created here' }, { status: 400 });
    // A tab with a starting set (Season Readings: Fall 2026) is filled in at the moment a person asks for it to be made
    try { await createTab(t.title, t.columns, t.seed || [], { who: user.name || user.email }); refreshSite(); return NextResponse.json({ ok: true }); }
    catch (e) { return NextResponse.json({ error: e.message }, { status: 502 }); }
  }
  if (remove) {
    if (!t.add || row == null) return NextResponse.json({ error: 'Rows can’t be removed from this tab' }, { status: 400 });
    try { await removePlain(t.title, Number(row), { before, who: user.name || user.email }); refreshSite(); return NextResponse.json({ ok: true, removed: Number(row) }); }
    catch (e) {
      if (e instanceof ConflictError) return NextResponse.json({ error: e.message, conflict: e.current }, { status: 409 });
      return NextResponse.json({ error: /^Sheets|^Google/.test(e.message) ? 'Could not change the sheet. Try again shortly.' : e.message }, { status: 400 });
    }
  }
  if (row == null && !t.add) return NextResponse.json({ error: 'Rows can’t be added to this tab' }, { status: 400 });
  const clean = {}, errors = {}, ctx = { ...before, ...changes };
  for (const [col, raw] of Object.entries(changes)) {
    if ((t.locked || []).includes(col)) { errors[col] = 'Can’t be changed here'; continue; }
    const r = checkCell(typeOf(t.key, col, ctx), raw);
    if (r.error) errors[col] = r.error; else clean[col] = r.value;
  }
  if (t.key === 'ads' && !Object.keys(errors).length) Object.assign(errors, checkCampaign({ ...before, ...clean }) || {});
  if (Object.keys(errors).length) return NextResponse.json({ error: 'Some fields need fixing', errors }, { status: 400 });
  const who = user.name || user.email;
  // One-to-one mentors: a mentor saved with no booking link gets a Calendly booking page made for them (lib/ops/mentorpage.js)
  let note = '';
  if (t.key === 'mmentors') {
    const after = { ...before, ...clean };
    if (String(after.mentor || '').trim() && !String(after.booking_url || '').trim()) {
      const page = await makeBookingPage(after.mentor);
      note = page.note;
      if (page.url) clean.booking_url = page.url;
    }
  }
  try {
    if (t.columns) await ensureColumns(t.title, Object.keys(clean).filter(c => t.columns.includes(c)));
    const result = row == null ? { added: await addPlain(t.title, clean, { who }) } : { written: await updatePlain(t.title, Number(row), clean, { before, who }) };
    refreshSite(); // the site and dashboard show it now, not in 5 minutes
    if (t.key === 'team') revalidateTag(TEAM_TAG, { expire: 0 }); // who can sign in, and as what
    return NextResponse.json({ ok: true, ...result, ...(note ? { note } : {}) });
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: e.message, conflict: e.current }, { status: 409 });
    console.error('Site save failed', tab, e.message);
    return NextResponse.json({ error: /^Sheets|^Google/.test(e.message) ? 'Could not save to the sheet. Try again shortly.' : e.message }, { status: 502 });
  }
}
