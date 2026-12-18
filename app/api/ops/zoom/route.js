import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { ConflictError, updateRows } from '@/lib/ops/store';
import { refreshSite } from '@/lib/ops/refresh';
import { loadCalendar } from '@/lib/calendar';
import { todayET, zoomLinkOf } from '@/lib/events';
import { seriesLink, eachLinks, zoomTrouble } from '@/lib/ops/zoomlinks';

// The program page's "Create Zoom link" (Links › Join, app/ops/programs/ZoomLink.js). mode "series": one recurring meeting
// for every coming session of the series (one link); mode "each": its own meeting for every coming session (and later ones,
// lib/ops/zoomlinks.js); a single session gets its own. Hosted by ZOOM_HOST_EMAIL, recorded to the cloud; the links are
// saved on the sessions' "Zoom link" field. Asking again never makes a second meeting (the [ep:…] tag finds it).
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  if (!canEditEvents(user)) return NextResponse.json({ error: 'Only Jacob, Irene and Floss can make Zoom links' }, { status: 403 });
  const { id, title, mode, action, link: newLink, before: oldLink = '' } = await req.json().catch(() => ({}));
  if (!/^E\d+$/i.test(String(id || ''))) return NextResponse.json({ error: 'Which session? (an E number)' }, { status: 400 });

  const cal = await loadCalendar({ fresh: true });
  const ev = cal.find(e => String(e.sched_id).toUpperCase() === String(id).toUpperCase());
  if (!ev) return NextResponse.json({ error: `${id} isn’t on the calendar` }, { status: 404 });
  const today = todayET(), who = user.name || user.email;
  const sessions = ev.series ? cal.filter(e => e.series === ev.series) : [ev];

  // "Change" on a shared series link (the Sunday Practicums): every coming session that carried the old link gets the new one,
  // so one change covers the series. Sessions with their own different link are left alone.
  if (action === 'set') {
    const url = String(newLink || '').trim();
    if (!/^https:\/\/\S+$/.test(url)) return NextResponse.json({ error: 'Paste the full link, starting https://' }, { status: 400 });
    const old = String(oldLink || '').trim();
    const coming = sessions.filter(e => !/cancel/i.test(e.status || '') && (e.end_date || e.date) >= today);
    // The first link for a program (Dec 18 2026, Meditation Resolution: one meeting made by hand for all ten sessions): every coming session
    // that has no link of its own gets it, so none of them falls back to a Circle live stream or "the link will follow"
    const targets = coming.filter(e => e.sched_id === ev.sched_id || (old ? zoomLinkOf(e) === old : !zoomLinkOf(e)));
    try {
      await updateRows('details', targets.map(e => ({ id: e.sched_id, changes: { 'Zoom Link': url }, before: { 'Zoom Link': zoomLinkOf(e) } })), { who, create: true });
    } catch (e) {
      if (e instanceof ConflictError) return NextResponse.json({ error: 'Someone changed a Zoom link a moment ago. Reload to see it.' }, { status: 409 });
      throw e;
    }
    refreshSite();
    return NextResponse.json({ ok: true, link: url, message: targets.length > 1 ? `Saved for all ${targets.length} coming sessions${old ? ' that used the old link' : ' without a link of their own'}.` : 'Saved.' });
  }
  try {
    if (mode === 'each' || sessions.length === 1) {
      const r = await eachLinks(sessions, { title, today, who });
      if (r.failed.length && !r.made) return NextResponse.json({ error: zoomTrouble(r.failed[0].error) }, { status: 502 });
      if (r.made) refreshSite();
      const n = Object.keys(r.links).length;
      const message = !r.made ? 'Every coming session already has its Zoom link, so nothing new was made.'
        : sessions.length === 1 ? 'Made the Zoom meeting, recorded to the cloud. The link is saved here and goes in the reminder emails.'
        : `Made ${r.made} Zoom meeting${r.made === 1 ? '' : 's'}, one for each session (${n} coming sessions now have their own link), recorded to the cloud. A session added later gets its own meeting too.${r.failed.length ? ` ${r.failed.length} couldn’t be made: ${zoomTrouble(r.failed[0].error)}` : ''}`;
      return NextResponse.json({ ok: true, link: r.links[ev.sched_id] || Object.values(r.links)[0] || '', message });
    }
    const has = sessions.map(zoomLinkOf).find(Boolean);
    if (has) return NextResponse.json({ ok: true, link: has, message: 'This already has a Zoom link, so nothing new was made.' });
    const r = await seriesLink(sessions, { title, today, who });
    if (r.error) return NextResponse.json({ error: r.error }, { status: 400 });
    refreshSite();
    return NextResponse.json({ ok: true, link: r.link, message: `Made one Zoom meeting for all ${r.sessions} coming sessions, recorded to the cloud. The link is saved here and goes in the reminder emails.` });
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: 'Someone changed a Zoom link a moment ago. Reload to see it.' }, { status: 409 });
    console.error('Create Zoom link failed', e.message);
    return NextResponse.json({ error: zoomTrouble(e.message) }, { status: 502 });
  }
}
