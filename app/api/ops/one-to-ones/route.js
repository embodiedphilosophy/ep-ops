import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canMentor } from '@/lib/ops/nav';
import { oneToOnes, mentorsWithTypes } from '@/lib/ops/onetoones';
import { cancelBooking, setHours } from '@/lib/mentee/calendly';
import { cleanHours } from '@/lib/mentee/mentors';
import { todayET } from '@/lib/events';
import { getMeeting } from '@/lib/zoom';
import { logSettingChange } from '@/lib/ops/store';

export const dynamic = 'force-dynamic';

// One booking the signed-in person may act on: directors any, a guest mentor only their own
async function bookingFor(user, uuid) {
  if (!user || !canMentor(user) || !uuid) return null;
  const DAY = 864e5, now = Date.now();
  const o = await oneToOnes({ days: 120, now: now - 2 * DAY, mentorEmail: user.director ? '' : user.email });
  return o.items.find(x => x.uuid === uuid) || null;
}

// GET ?start=<booking>: open the Zoom meeting as its host. Zoom's start link lasts about two hours, so it is asked for at the click.
// If Zoom won't give one (the meeting sits on a Zoom account Ops can't read), the ordinary join link opens instead.
export async function GET(req) {
  const user = await currentUser();
  const uuid = new URL(req.url).searchParams.get('start') || '';
  const b = await bookingFor(user, uuid).catch(() => null);
  if (!b) return NextResponse.redirect(new URL('/ops/mentorship?view=one-to-ones', req.url));
  const id = (String(b.joinUrl).match(/\/j\/(\d{9,12})/) || [])[1];
  if (id) {
    try { const m = await getMeeting(id); if (/^https:\/\/[\w.-]*zoom\.us\//.test(m.start_url || '')) return NextResponse.redirect(m.start_url); }
    catch (e) { console.error('one-to-one host link', e.message); }
  }
  if (/^https:\/\//.test(b.joinUrl)) return NextResponse.redirect(b.joinUrl);
  return NextResponse.redirect(new URL('/ops/mentorship?view=one-to-ones&zoom=none', req.url));
}

// POST { action: 'hours', mentor?, timezone, days: { 'YYYY-MM-DD': [{ from, to }] } }: a mentor's open times, written to their Calendly
// event type (only those days and hours can be booked). A guest mentor sets their own; a director may set any mentor's.
async function hours(user, { mentor, timezone, days }) {
  const mentors = await mentorsWithTypes();
  const email = String(user.director && mentor ? mentor : user.email).toLowerCase();
  const m = mentors.find(x => x.email === email);
  if (!m || (!user.director && email !== String(user.email).toLowerCase())) return NextResponse.json({ error: 'You can only set your own times.' }, { status: 403 });
  if (!m.eventType) return NextResponse.json({ error: 'Ops can’t find this mentor’s booking page on EP’s Calendly. Check the link in Settings → Sahṛdaya Upāya → One-to-one mentors.' }, { status: 400 });
  let tz = String(timezone || 'Europe/London');
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { return NextResponse.json({ error: 'That time zone isn’t one Ops knows.' }, { status: 400 }); }
  const c = cleanHours(days, { from: m.from, to: m.to, today: todayET() });
  if (c.error) return NextResponse.json({ error: c.error }, { status: 400 });
  if (!Object.keys(c.days).length) return NextResponse.json({ error: 'Nothing to save.' }, { status: 400 });
  try { await setHours(m.eventType, { timezone: tz, days: c.days }); }
  catch (e) {
    const msg = /write not allowed/.test(e.message) ? 'Calendly’s key in Ops can’t change times yet. Jacob can make a new Calendly key that also allows availability:write; until then the times are set in Calendly.' : 'Calendly didn’t take the times. Try again in a minute.';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
  const summary = Object.entries(c.days).map(([d, iv]) => `${d} ${iv.length ? iv.map(i => `${i.from}–${i.to}`).join(', ') : 'closed'}`).join('; ');
  await logSettingChange(user.email, 'Calendly', `One-to-one times · ${m.name || m.email}`, `hours (${tz})`, '', summary.slice(0, 480)).catch(() => {});
  return NextResponse.json({ ok: true, days: c.days });
}

// POST { action: 'cancel', uuid, reason }: cancel in Calendly, which emails the mentee with the reason
export async function POST(req) {
  const user = await currentUser();
  const body = await req.json().catch(() => ({}));
  const { action, uuid, reason } = body;
  if (action === 'hours') { if (!user || !canMentor(user)) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 }); return hours(user, body); }
  if (action !== 'cancel') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  if (!String(reason || '').trim()) return NextResponse.json({ error: 'Add a line for the mentee about why, so the email Calendly sends makes sense.' }, { status: 400 });
  const b = await bookingFor(user, uuid).catch(() => null);
  if (!b) return NextResponse.json({ error: 'That booking isn’t one you can change, or it has already gone.' }, { status: 404 });
  try { await cancelBooking(uuid, `${String(reason).trim()}\n\n— ${user.name || user.email}`); }
  catch (e) {
    const msg = /write not allowed/.test(e.message) ? 'Calendly’s key in Ops can only read bookings, so this one can’t be cancelled from here yet. Jacob can make a new Calendly key that also allows changing bookings (scheduled_events:write); until then, cancel it in Calendly.' : 'Calendly didn’t take the cancellation. Try again in a minute.';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
  await logSettingChange(user.email, 'Calendly', `One-to-one ${b.name || b.email}`, 'status', b.start, `cancelled: ${String(reason).trim().slice(0, 200)}`).catch(() => {});
  return NextResponse.json({ ok: true });
}
