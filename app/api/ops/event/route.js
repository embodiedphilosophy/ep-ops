import { NextResponse } from 'next/server';
import { ensureEntry } from '@/lib/ops/programentry';
import { refreshSite } from '@/lib/ops/refresh';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents, isTeacher } from '@/lib/ops/nav';
import { getRow, updateRow, updateRows, nextId, ensureColumns, TABLES, ConflictError } from '@/lib/ops/store';
import { loadCalendar } from '@/lib/calendar';
import { readRange, toObjects } from '@/lib/google';
import { moveEventTasks, closeEventTasks } from '@/lib/ops/eventtasks';
import { zoomMode } from '@/lib/zoomplan';
import { FIELDS, check } from '@/lib/ops/eventfields';
import { todayET } from '@/lib/events';
import { emailBook, emailsFor, missingNote } from '@/lib/ops/teacheremails';
import { followCircle } from '@/lib/ops/circlefollow';
import { reorderLessons } from '@/lib/ops/circlecourse';
import { byWhen } from '@/lib/ops/when';
import { requestsFor, markEdited } from '@/lib/ops/teacherask';
import { embedNote } from '@/lib/ops/vimeoembed';

export const dynamic = 'force-dynamic';
const ID = /^E\d{3,}$/;

async function editor({ teachers = false } = {}) {
  const user = await currentUser();
  if (!user) return [null, NextResponse.json({ error: 'Please sign in again' }, { status: 401 })];
  if (!canEditEvents(user) && !(teachers && isTeacher(user))) return [null, NextResponse.json({ error: 'Only Jacob, Irene and Floss can edit events' }, { status: 403 })];
  return [user];
}
// A teacher may change the title and description of a session they teach (named in Teachers & Hosts, or their email in
// its reminder emails), nothing else: the "Send to the teacher to edit" link lands them here (lib/ops/teacherask.js)
const TEACHER_FIELDS = ['Public Title', 'Summary'];
const teaches = (user, sc, dt) => String(sc?.fields['Teachers & Hosts'] || '').split(',').map(x => x.trim()).includes(user.name)
  || String(dt?.fields['Teacher/Host Emails'] || '').toLowerCase().split(/[\s,;]+/).includes(String(user.email).toLowerCase());

// GET ?id=E028 → the event's editable values, straight from Schedule and Event Details
export async function GET(req) {
  try { return await getEvent(req); }
  catch (e) {
    console.error('Event read failed', e.message);
    return NextResponse.json({ error: /\b429\b|Quota/i.test(e.message) ? 'Google’s sheet is busy for a moment (too many reads this minute). Try again in a few seconds.' : 'Couldn’t read this session just now. Try again shortly.' }, { status: 503 });
  }
}
async function getEvent(req) {
  const [user, denied] = await editor({ teachers: true }); if (!user) return denied;
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!ID.test(id)) return NextResponse.json({ error: 'Unknown event' }, { status: 400 });
  const [schedule, details] = await Promise.all([getRow('schedule', id), getRow('details', id)]);
  if (!schedule) return NextResponse.json({ error: `${id} isn't on the Schedule tab` }, { status: 404 });
  const values = {}, locked = [...schedule.locked, ...(details?.locked || [])];
  for (const f of FIELDS) values[f.key] = (f.table === 'schedule' ? schedule.fields : details?.fields || {})[f.key] ?? '';
  if (!canEditEvents(user)) {
    if (!teaches(user, schedule, details)) return NextResponse.json({ error: 'You don’t teach this session' }, { status: 403 });
    return NextResponse.json({ id, values: Object.fromEntries(TEACHER_FIELDS.map(k => [k, values[k] ?? ''])), teacher: true });
  }
  const ask = (await requestsFor([id]).catch(() => ({})))[id] || null;
  return NextResponse.json({ id, values, locked, ask });
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const keyOf = (date, track) => `${date}-${String(track).toLowerCase()}`;
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// POST { action: 'add', date, track, name, time?, teachers?, past?, video?, summary? }   a new event on the Schedule tab (past: already over, Status Done)
//      { action: 'move', id, date }                             a new date; its open tasks move with it
//      { action: 'when', id, date, time, before: { date, time } }   a module's date and time (Program Design), the program's order following
//      { action: 'cancel' | 'restore', id }                     Status Cancelled (hidden everywhere) / back
//      { id, changes: { field: value }, before: { field: value as shown } }   edit details
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const [user, denied] = await editor({ teachers: !body.action }); if (!user) return denied;
  const who = user.name || user.email;
  try {
    if (body.action === 'add') return await addEvent(body, who);
    if (body.action === 'move') return await moveEvent(body, who);
    if (body.action === 'when') return await setWhen(body, who);
    if (body.action === 'cancel' || body.action === 'restore') return await setCancelled(body, who);
    if (body.action === 'cancelMany') return await cancelMany(body, who);
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: e.message, conflict: e.current }, { status: 409 });
    console.error('Event action failed', body.action, e.message);
    return fail(/^Sheets|^Google|^Motion/.test(e.message) ? 'Could not save. Try again shortly.' : e.message, 502);
  }
  const { id, changes = {}, before = {} } = body;
  if (!ID.test(String(id))) return NextResponse.json({ error: 'Unknown event' }, { status: 400 });
  const teacher = !canEditEvents(user);
  if (teacher) {
    const [sc, dt] = await Promise.all([getRow('schedule', id), getRow('details', id)]);
    if (!teaches(user, sc, dt)) return NextResponse.json({ error: 'You don’t teach this session' }, { status: 403 });
    if (Object.keys(changes).some(k => !TEACHER_FIELDS.includes(k))) return NextResponse.json({ error: 'You can change the title and description' }, { status: 403 });
  }
  const byTable = { schedule: {}, details: {} }, errors = {};
  for (const [key, raw] of Object.entries(changes)) {
    const f = FIELDS.find(x => x.key === key);
    if (!f) { errors[key] = 'Not an editable field'; continue; }
    const r = check(f, raw);
    if (r.error) errors[key] = r.error; else byTable[f.table][key] = r.value;
  }
  if (Object.keys(errors).length) return NextResponse.json({ error: 'Some fields need fixing', errors }, { status: 400 });
  const pick = keys => Object.fromEntries(keys.filter(k => k in before).map(k => [k, before[k]]));
  let note = '';
  try {
    // New teachers (or host) and no reminder emails typed: the emails follow them, so only they get this session's reminders
    const people = 'Teachers & Hosts' in byTable.schedule || 'Course Host' in byTable.details;
    if (people && !('Teacher/Host Emails' in byTable.details)) {
      const [sc, dt] = await Promise.all([getRow('schedule', id), getRow('details', id)]);
      const r = emailsFor(await emailBook(), byTable.schedule['Teachers & Hosts'] ?? sc?.fields['Teachers & Hosts'] ?? '', byTable.details['Course Host'] ?? dt?.fields['Course Host'] ?? '');
      if (r.emails !== String(dt?.fields['Teacher/Host Emails'] ?? '').trim()) byTable.details['Teacher/Host Emails'] = r.emails;
      note = missingNote(r.missing);
    }
    const fresh = FIELDS.filter(f => f.ensure && f.key in byTable[f.table]);
    if (fresh.length) await ensureColumns(TABLES.details.title, fresh.map(f => f.key), { headerRow: TABLES.details.headerRow });
    const written = [
      ...(await updateRow('schedule', id, byTable.schedule, { before: pick(Object.keys(byTable.schedule)), who })),
      // Older events may not have an Event Details row yet: add it
      ...(await updateRow('details', id, byTable.details, { before: pick(Object.keys(byTable.details)), who, create: true })),
    ];
    if (written.length) refreshSite();
    // The Circle event follows the title, description and time (only when Circle is switched on, and only for sessions taught there)
    const circle = written.length && ['Public Title', 'Summary', 'Time', 'Teachers & Hosts'].some(k => k in changes)
      ? await followCircle([{ id, track: String((await getRow('schedule', id))?.fields.Track || '').toUpperCase() }]) : '';
    if (teacher && written.length) await markEdited([id], user);
    // A new Vimeo video id: make sure Vimeo lets it play on the website (lib/ops/vimeoembed.js)
    const video = byTable.details['Vimeo Video ID'] ? await embedNote(byTable.details['Vimeo Video ID']) : '';
    return NextResponse.json({ ok: true, written, note: `${note}${circle}${video}`.trim(), message: written.length ? `Saved. The website updates within a minute.${note ? ` ${note}` : ''}${circle}${video}` : 'Nothing to save.' });
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: e.message, conflict: e.current }, { status: 409 });
    console.error('Event save failed', id, e.message);
    return NextResponse.json({ error: /^Sheets|^Google/.test(e.message) ? 'Could not save to the sheet. Try again shortly.' : e.message }, { status: 502 });
  }
}


async function addEvent({ date, track, name, time = '', teachers = '', past = false, video = '', summary = '' }, who) {
  const tracks = toObjects(await readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:A50")).map(r => String(r.track).toUpperCase()).filter(Boolean);
  const T = String(track || '').toUpperCase();
  if (!DATE.test(String(date)) || isNaN(Date.parse(date))) return fail('Pick a date');
  if (!tracks.includes(T)) return fail(`Pick a track (${tracks.join(', ')})`);
  const title = String(name || '').trim();
  if (!title || title.length > 120) return fail('Give it a name (up to 120 characters)');
  const t = FIELDS.find(f => f.key === 'Time'), tm = check(t, time);
  if (tm.error) return fail(tm.error);
  // A past event (Events → Past) is already over: it goes in as Done, with its replay
  let extra = {};
  if (past) {
    if (date >= todayET()) return fail('A past event needs a date before today');
    const v = check(FIELDS.find(f => f.key === 'Vimeo Video ID'), video);
    if (v.error) return fail(v.error);
    const sm = check(FIELDS.find(f => f.key === 'Summary'), summary);
    if (sm.error) return fail(sm.error);
    extra = Object.fromEntries(Object.entries({ 'Vimeo Video ID': v.value, Summary: sm.value }).filter(([, x]) => x));
  }
  const id = await nextId('schedule');
  await updateRow('schedule', id, { Date: date, Track: T, Event: title, 'Teachers & Hosts': check(FIELDS.find(f => f.key === 'Teachers & Hosts'), teachers).value, Time: tm.value, Status: past ? 'Done' : 'Not started' },
    { who, create: true, dates: ['Date'] });
  if (Object.keys(extra).length) await updateRow('details', id, extra, { who, create: true });
  refreshSite();
  // A standalone event (a workshop on its own) is a program: it gets its Course Library entry now, tied to its session ID
  let entryNote = '';
  if (T === 'EVENT' && !past) {
    const e = await ensureEntry({ series: id, title, track: T, teachers: check(FIELDS.find(f => f.key === 'Teachers & Hosts'), teachers).value, start: date }, who).catch(err => { console.error('Course Library entry failed', err.message); return null; });
    if (e?.made) entryNote = ' Its Course Library entry is made: fill it in from its page.';
  }
  const vnote = extra['Vimeo Video ID'] ? (await embedNote(extra['Vimeo Video ID'])).trim() : '';
  return NextResponse.json({ ok: true, id, key: keyOf(date, T), ...(vnote || entryNote ? { message: `${vnote}${entryNote}`.trim() } : {}) });
}

async function moveEvent({ id, date }, who) {
  if (!ID.test(String(id))) return fail('Unknown event');
  if (!DATE.test(String(date)) || isNaN(Date.parse(date))) return fail('Pick the new date');
  const ev = (await loadCalendar({ fresh: true, includeCancelled: true })).find(e => e.sched_id === id);
  if (!ev) return fail(`${id} isn't on the Calendar`, 404);
  if (ev.date === date) return fail('That’s already its date');
  const row = await getRow('schedule', id);
  await updateRow('schedule', id, { Date: date }, { before: { Date: row.fields.Date }, who, dates: ['Date'] });
  let moved = 0, note = '';
  try { moved = await moveEventTasks(ev.id, keyOf(date, ev.track), ev.date, date); }
  catch (e) { note = ' Its tasks couldn’t be moved in Motion; the daily sync will make new ones.'; console.error('Task move failed', e.message); }
  if (zoomMode(ev.zoom) === 'one-off') note += ' The Zoom sync makes a meeting for the new date; delete the old one in Zoom.';
  refreshSite();
  note += await followCircle([{ id, track: String(ev.track || '').toUpperCase() }]);
  return NextResponse.json({ ok: true, key: keyOf(date, ev.track), message: `Moved to ${date}.${moved ? ` ${moved} open task${moved === 1 ? '' : 's'} moved with it.` : ''}${note}` });
}

// Program Design › Curriculum (Dec 18 2026): a module's date and time in one save. The module then takes its place in the program's order
// (date, then time: lib/ops/when.js), and so does everything that lists the sessions: the landing page reads them in that order, the
// Circle events follow their new times (and a shared title's "Session n" numbers), and a Circle course's upcoming lessons follow too.
async function setWhen({ id, date, time, before = {} }, who) {
  if (!ID.test(String(id))) return fail('Unknown event');
  if (!DATE.test(String(date)) || isNaN(Date.parse(date))) return fail('Pick the date');
  const tm = String(time || '').trim() ? check(FIELDS.find(f => f.key === 'Time'), time) : { value: '' };
  if (tm.error) return fail(tm.error);
  const cal = await loadCalendar({ fresh: true, includeCancelled: true }), ev = cal.find(e => e.sched_id === id);
  if (!ev) return fail(`${id} isn't on the Calendar`, 404);
  // Someone else moved it since the page was opened: say so rather than overwrite
  if (before.date && before.date !== ev.date) return NextResponse.json({ error: `Someone moved this to ${ev.date} since you opened the page. Reload and try again.` }, { status: 409 });
  const row = await getRow('schedule', id), changes = {};
  if (date !== ev.date) changes.Date = date;
  if (tm.value !== String(row.fields.Time || '').trim() && (tm.value || row.fields.Time)) changes.Time = tm.value;
  if (!Object.keys(changes).length) return NextResponse.json({ ok: true, message: 'Nothing changed.' });
  const was = { Date: row.fields.Date, Time: row.fields.Time };
  await updateRow('schedule', id, changes, { before: Object.fromEntries(Object.keys(changes).map(k => [k, was[k]])), who, dates: ['Date'] });
  let note = '', moved = 0;
  if (changes.Date) {
    try { moved = await moveEventTasks(ev.id, keyOf(date, ev.track), ev.date, date); }
    catch (e) { note = ' Its tasks couldn’t be moved; the daily sync will make new ones.'; console.error('Task move failed', e.message); }
    if (zoomMode(ev.zoom) === 'one-off') note += ' The Zoom sync makes a meeting for the new date; delete the old one in Zoom.';
  }
  refreshSite();
  // Its place now, among the program's sessions
  const now = { ...ev, date, time: changes.Time !== undefined ? (changes.Time || ev.time) : ev.time };
  const sibs = ev.series ? cal.filter(e => e.series === ev.series && !/cancel/i.test(e.status) && e.sched_id) : [ev];
  const order = sibs.map(e => (e.sched_id === id ? now : e)).sort(byWhen), place = order.findIndex(e => e.sched_id === id) + 1;
  const ids = order.map(e => e.sched_id);
  note += await followCircle(order.map(e => ({ id: e.sched_id, track: String(e.track || '').toUpperCase() })));
  note += await reorderLessons(ids, who).catch(() => '');
  const placeWords = order.length > 1 ? ` It is now module ${place} of ${order.length}.` : '';
  return NextResponse.json({ ok: true, place, message: `Saved: ${date}${now.time ? `, ${now.time}` : ''}.${placeWords}${moved ? ` ${moved} open task${moved === 1 ? '' : 's'} moved with it.` : ''} The landing page shows the new order within a minute.${note}` });
}

// The program page's "Cancel event" for a program with several sessions still to come: every one given, in one sheet write,
// their open tasks closed. Each comes back one at a time from Programs → Cancelled.
async function cancelMany({ ids }, who) {
  const want = [...new Set((Array.isArray(ids) ? ids : []).map(x => String(x).toUpperCase()).filter(x => ID.test(x)))].slice(0, 80);
  if (!want.length) return fail('Which sessions?');
  const cal = await loadCalendar({ fresh: true, includeCancelled: true });
  const evs = want.map(id => cal.find(e => e.sched_id === id)).filter(e => e && !/cancel/i.test(e.status));
  if (!evs.length) return fail('Those sessions are already cancelled or aren’t on the Calendar');
  await updateRows('schedule', evs.map(e => ({ id: e.sched_id, changes: { Status: 'Cancelled' } })), { who });
  let closed = 0;
  for (const e of evs) { try { closed += await closeEventTasks(e.id); } catch (err) { console.error('Closing tasks failed', e.id, err.message); } }
  refreshSite();
  return NextResponse.json({ ok: true, cancelled: evs.length, message: `Cancelled ${evs.length} session${evs.length === 1 ? '' : 's'}. ${evs.length === 1 ? 'It’s' : 'They’re'} off the website, reminders and the newsletter.${closed ? ` ${closed} open task${closed === 1 ? '' : 's'} closed.` : ''}` });
}

async function setCancelled({ id, action }, who) {
  if (!ID.test(String(id))) return fail('Unknown event');
  const ev = (await loadCalendar({ fresh: true, includeCancelled: true })).find(e => e.sched_id === id);
  if (!ev) return fail(`${id} isn't on the Calendar`, 404);
  const row = await getRow('schedule', id);
  const status = action === 'cancel' ? 'Cancelled' : 'Not started';
  await updateRow('schedule', id, { Status: status }, { before: { Status: row.fields.Status }, who });
  let closed = 0;
  if (action === 'cancel') { try { closed = await closeEventTasks(ev.id); } catch (e) { console.error('Closing tasks failed', e.message); } }
  refreshSite();
  return NextResponse.json({ ok: true, message: action === 'cancel'
    ? `Cancelled. It’s off the website, reminders and the newsletter.${closed ? ` ${closed} open task${closed === 1 ? '' : 's'} closed.` : ''}`
    : 'Restored. The daily sync makes its tasks again.' });
}
