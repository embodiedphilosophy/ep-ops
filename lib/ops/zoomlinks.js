// Zoom meetings made from Ops, with the join link saved on the session's "Zoom link" field (Event Details), so the
// dashboard, the reminder emails and the website all use it. Two ways a series can run:
//   series → ONE recurring meeting for every coming session (the Sunday Practicums: one link for the mentees)
//   each   → its OWN meeting per session (the Saturday Open Sessions); the sessions are marked "Zoom: its own meeting"
//            (Zoom Type = one-off), so a session added later, and the daily job, make its meeting automatically.
// Every meeting carries an [ep:…] tag (lib/zoomplan.js), so asking again never makes a second one.
import { updateRow } from './store';
import { getMeeting } from '../zoom';
import { ensureMeeting, zoomMode } from '../zoomplan';
import { zoomLinkOf } from '../events';

const live = e => !/cancel/i.test(e.status || '');
const addDay = d => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
const daysOf = e => { const out = []; for (let d = e.date; d <= (e.end_date && e.end_date > e.date ? e.end_date : e.date); d = addDay(d)) out.push(d); return out; };
const nameOf = (e, program) => {
  const mod = String(e.module_title || '').trim(), prog = String(program || e.program_name || '').trim();
  return (prog && mod ? `${prog}: ${mod}` : e.public_title || mod || prog || e.title).slice(0, 190);
};

// Zoom's answers, in words staff can act on
export const zoomTrouble = msg => /4711|does not contain scopes/.test(msg)
  ? 'Zoom won’t let Ops make meetings yet: the Zoom app is missing a permission. Jacob can add it in the Zoom app’s Scopes (meeting:write:meeting:admin and the other meeting scopes), then try again.'
  : /invalid_client|Zoom auth failed/.test(msg) ? 'Ops can’t sign in to Zoom (the Zoom app’s keys in Vercel don’t match). Jacob can check the Zoom app’s Client ID and secret.'
  : /credentials are not set/.test(msg) ? 'Zoom isn’t connected to Ops yet.'
  : 'Zoom didn’t answer as expected. Try again in a minute.';

// No upcoming list is passed to ensureMeeting on purpose: with one, it "adopts" any tagged meeting with the same title,
// and two sessions with no module title yet share a title. The tag alone finds a meeting again.
async function meetingFor(plan) {
  const r = await ensureMeeting({ registration: '', ...plan });
  const link = (await getMeeting(r.meeting)).join_url;
  if (!link) throw new Error('Zoom made the meeting but gave no join link');
  return link;
}
const save = (e, changes, who) => updateRow('details', e.sched_id, changes, { before: { 'Zoom Link': zoomLinkOf(e) }, who, create: true });

// One recurring meeting for the series' coming sessions; the link goes on the first coming session (it covers the series).
export async function seriesLink(sessions, { title, today, who }) {
  const coming = sessions.filter(live).filter(e => (e.end_date || e.date) >= today).sort((a, b) => a.date.localeCompare(b.date));
  if (!coming.length) return { made: 0, error: 'There are no coming sessions to make a meeting for.' };
  const dates = [...new Set(coming.flatMap(daysOf))].filter(d => d >= today).sort();
  const first = coming[0];
  const link = await meetingFor({ key: first.series || first.sched_id, kind: coming.length > 1 ? 'series' : 'one-off', title: String(title || first.program_name || first.title).slice(0, 190), dates, time: first.time, duration: Number(first.duration_minutes) || 90 });
  await save(first, { 'Zoom Link': link }, who);
  return { made: 1, link, sessions: dates.length };
}

// Its own meeting for each coming session that has no link yet; each session is marked "its own meeting".
export async function eachLinks(sessions, { title, today, who }) {
  const coming = sessions.filter(live).filter(e => (e.end_date || e.date) >= today).sort((a, b) => a.date.localeCompare(b.date));
  const out = { made: 0, links: {}, failed: [] };
  for (const e of coming) {
    if (zoomLinkOf(e)) { out.links[e.sched_id] = zoomLinkOf(e); continue; }
    try {
      const link = await meetingFor({ key: e.sched_id, kind: 'one-off', title: nameOf(e, title), dates: daysOf(e).filter(d => d >= today), time: e.time, duration: Number(e.duration_minutes) || 90 });
      await save(e, { 'Zoom Link': link, 'Zoom Type': 'one-off' }, who);
      out.links[e.sched_id] = link; out.made++;
    } catch (err) { out.failed.push({ id: e.sched_id, error: err.message }); if (/4711|scopes|auth failed|invalid_client|not set/.test(err.message)) break; }
  }
  return out;
}

// The daily job: every coming session marked "Zoom: its own meeting" that still has no link gets one.
export async function fillOwnLinks(cal, { today, who = 'Daily job' }) {
  const want = cal.filter(e => e.sched_id && live(e) && zoomMode(e.zoom) === 'one-off' && !zoomLinkOf(e) && (e.end_date || e.date) >= today);
  if (!want.length) return { made: 0, failed: [] };
  return eachLinks(want, { today, who });
}
