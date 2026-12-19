import { revalidateTag } from 'next/cache';
import { calendarEvents, googleConfigured, delegatedToken, CALENDAR_TAG } from '../google';

// Team meetings come from Google Calendar (the "Team Meetings Calendar" by default; add more IDs,
// comma-separated, in OPS_TEAM_CALENDARS). Each calendar must be shared with the site's service account.
// A person sees a meeting only when they are a guest on the Google event (directors see them all).
const TEAM_CALENDARS = () => String(process.env.OPS_TEAM_CALENDARS || 'c_6oagcm22im6p6eupoguvm5jk3g@group.calendar.google.com')
  .split(',').map(s => s.trim()).filter(Boolean);
// The calendar new meetings go on (the first one): the Master Schedule's Add event opens Google Calendar on it
export const teamCalendarId = () => TEAM_CALENDARS()[0] || '';
const lower = s => String(s || '').trim().toLowerCase();
const TZ = 'America/New_York';
const dayLabel = d => new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric' }).format(d);
const timeLabel = d => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(d).replace(':00', '').replace(' ', '').toLowerCase();
const videoLink = ev => ev.hangoutLink
  || (ev.conferenceData?.entryPoints || []).find(p => p.entryPointType === 'video')?.uri
  || (`${ev.location || ''} ${ev.description || ''}`.match(/https:\/\/[\w.-]*zoom\.us\/[^\s"<>]+/) || [])[0] || '';

const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const hm = d => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

// `back`: days before today to include too (the Master Schedule calendar shows the current month, past days included)
export async function teamMeetingsFor(user, days = 14, { back = 0 } = {}) {
  if (!googleConfigured()) return { meetings: [], error: '' };
  const email = lower(user.email);
  const from = new Date(Date.now() - back * 864e5), to = new Date(Date.now() + days * 864e5);
  const out = [], seen = new Set(), errors = [];
  for (const id of TEAM_CALENDARS()) {
    let items;
    try { items = await calendarEvents(id, from.toISOString(), to.toISOString()); }
    catch (e) {
      const m = e.message;
      errors.push(/has not been used|is disabled|accessNotConfigured/i.test(m) ? 'the Google Calendar API isn’t turned on for the website’s Google Cloud project yet.'
        : /\b404\b|not ?found/i.test(m) ? 'the Team Meetings calendar isn’t shared with the website yet.' : m);
      continue;
    }
    for (const ev of items) {
      if (ev.status === 'cancelled') continue;
      const startRaw = ev.start?.dateTime || ev.start?.date; if (!startRaw) continue;
      const key = `${ev.iCalUID || ev.id}|${startRaw}`; if (seen.has(key)) continue;
      const guests = (ev.attendees || []).filter(a => !a.resource && a.email);
      const me = guests.find(g => lower(g.email) === email);
      if (!user.director && (!me || me.responseStatus === 'declined')) continue;
      seen.add(key);
      const allDay = !ev.start?.dateTime;
      const start = allDay ? new Date(`${startRaw}T12:00:00Z`) : new Date(startRaw);
      const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : null;
      out.push({
        id: key, title: ev.summary || '(No title)', at: start.getTime(),
        day: dayLabel(start), time: allDay ? 'All day' : `${timeLabel(start)}${end ? '–' + timeLabel(end) : ''} ET`,
        who: guests.filter(g => g.responseStatus !== 'declined').map(g => g.displayName || g.email.split('@')[0].replace(/^./, c => c.toUpperCase())).join(', '),
        link: videoLink(ev),
        // for the Master Schedule calendar: the New York date, and start/end as HH:MM (blank when all day)
        date: allDay ? startRaw : ymd(start), start: allDay ? '' : hm(start), end: allDay || !end ? '' : hm(end), allDay,
      });
    }
  }
  out.sort((a, b) => a.at - b.at);
  return { meetings: out, error: !out.length && errors.length ? errors[0] : '' };
}

// "+ Meeting" on This Week (Dec 19 2026): a meeting goes straight onto the team calendar with its guests invited by Google
// (sendUpdates=all: each guest gets Google's own invitation email and can say yes or no). It is written as the person who added it,
// through the same domain-wide delegation the team mailbox uses (lib/ops/gmail.js), so they are the organiser and replies go to them;
// if their account can't write to the team calendar, it is written as the team mailbox instead. Needs the Calendar scope added to the
// service account's delegation in Google Admin (docs/calendar-setup.md).
export const CALENDAR_WRITE_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const MAX_GUESTS = 50;

// Repeating meetings (Dec 19 2026): one Google event with a repeat rule, so guests get one invitation for the whole series and can
// accept it once; This Week lists each date (lib/google.js reads with singleEvents). `until` is the last day it may fall on (ET).
export const REPEATS = ['weekly', 'fortnightly', 'monthly', 'weekdays'];
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const weekdayOf = date => new Date(`${date}T12:00:00Z`).getUTCDay();
// Which of its weekday in the month a date is: 1–4, or -1 for the last (so "the 5th Friday" becomes "the last Friday", which every month has)
export const nthOf = date => { const d = Number(date.slice(8, 10)); return d > 28 ? -1 : Math.ceil(d / 7); };
const nextDay = date => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
// → the event's recurrence lines, or undefined for a one-off
export function repeatRule({ date, repeat, until }) {
  if (!repeat) return undefined;
  const parts = repeat === 'weekly' ? ['FREQ=WEEKLY'] : repeat === 'fortnightly' ? ['FREQ=WEEKLY', 'INTERVAL=2']
    : repeat === 'monthly' ? ['FREQ=MONTHLY', `BYDAY=${nthOf(date)}${DAYS[weekdayOf(date)]}`] : ['FREQ=WEEKLY', 'BYDAY=MO,TU,WE,TH,FR'];
  // Google wants UNTIL in UTC for a timed event: the early hours of the next day UTC is still the end of `until` in New York
  if (until) parts.push(`UNTIL=${nextDay(until).replace(/-/g, '')}T045959Z`);
  return [`RRULE:${parts.join(';')}`];
}

// What the pop-up sent, checked: → { meeting } or { error }
export function checkMeeting({ title, date, start, end, guests, meet, note, repeat, until } = {}) {
  const t = String(title || '').trim();
  if (!t) return { error: 'Give the meeting a name.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { error: 'Pick the day.' };
  if (!/^\d{2}:\d{2}$/.test(String(start || '')) || !/^\d{2}:\d{2}$/.test(String(end || ''))) return { error: 'Pick a start and end time.' };
  if (end <= start) return { error: 'The meeting has to end after it starts.' };
  const list = [...new Set((Array.isArray(guests) ? guests : []).map(lower).filter(Boolean))];
  const bad = list.find(g => !EMAIL.test(g));
  if (bad) return { error: `“${bad}” doesn’t look like an email address.` };
  if (list.length > MAX_GUESTS) return { error: `That’s more than ${MAX_GUESTS} guests.` };
  const r = REPEATS.includes(repeat) ? repeat : '';
  const u = r && /^\d{4}-\d{2}-\d{2}$/.test(String(until || '')) ? until : '';
  if (u && u < date) return { error: 'The last meeting can’t be before the first.' };
  if (r === 'weekdays' && [0, 6].includes(weekdayOf(date))) return { error: 'A meeting that repeats every weekday has to start on a weekday.' };
  return { meeting: { title: t.slice(0, 200), date, start, end, guests: list, meet: meet !== false, note: String(note || '').trim().slice(0, 4000), repeat: r, until: u } };
}

async function insertAs(sub, calendarId, body) {
  const q = new URLSearchParams({ sendUpdates: 'all', conferenceDataVersion: '1' });
  const res = await fetch(`${process.env.CALENDAR_API_BASE || 'https://www.googleapis.com'}/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${q}`, {
    method: 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${await delegatedToken(CALENDAR_WRITE_SCOPE, sub)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.ok) return { ev: await res.json() };
  let why = ''; try { why = (await res.json()).error?.message || ''; } catch {}
  return { status: res.status, why };
}

// → { ok, link, meet, as } or { error }
export async function createTeamMeeting(meeting, user) {
  if (!googleConfigured()) return { error: 'Google isn’t connected here.' };
  const calendarId = teamCalendarId();
  if (!calendarId) return { error: 'There’s no team calendar set.' };
  const me = lower(user?.email);
  const guests = me && !meeting.guests.includes(me) ? [me, ...meeting.guests] : meeting.guests;
  const body = {
    summary: meeting.title, description: meeting.note || undefined,
    start: { dateTime: `${meeting.date}T${meeting.start}:00`, timeZone: TZ },
    end: { dateTime: `${meeting.date}T${meeting.end}:00`, timeZone: TZ },
    attendees: guests.map(email => ({ email })), guestsCanSeeOtherGuests: true,
    ...(meeting.repeat ? { recurrence: repeatRule(meeting) } : {}),
    ...(meeting.meet ? { conferenceData: { createRequest: { requestId: `ops-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}),
  };
  const team = lower(process.env.TEAM_MAILBOX);
  const tries = [...new Set([/@embodiedphilosophy\.com$/.test(me) ? me : '', team].filter(Boolean))];
  if (!tries.length) return { error: 'Ops can only add meetings for an @embodiedphilosophy.com account.' };
  let last;
  for (const sub of tries) {
    last = await insertAs(sub, calendarId, body).catch(e => ({ status: 0, why: e.message }));
    if (last.ev) {
      try { revalidateTag(CALENDAR_TAG, { expire: 0 }); } catch { /* outside a request: the list catches up within 5 minutes */ }
      return { ok: true, link: last.ev.htmlLink || '', meet: videoLink(last.ev), as: sub };
    }
    // Only a refusal for this account is worth another try as the team mailbox
    if (![401, 403, 404, 0].includes(last.status) || /unauthorized_client/.test(last.why)) break;
  }
  const why = `${last?.status || ''} ${last?.why || ''}`;
  if (/unauthorized_client|Google auth failed: 401/.test(why)) return { error: 'Google hasn’t given Ops permission to add calendar events yet. Jacob needs to add the Calendar permission in Google Admin (docs/calendar-setup.md).' };
  if (/\b40[34]\b/.test(why)) return { error: 'Google wouldn’t let Ops add to the team calendar. Check the calendar is shared with your account with “Make changes to events”.' };
  console.error('Meeting add failed', last?.status, last?.why);
  return { error: 'Google Calendar didn’t take the meeting. Try again in a moment.' };
}
