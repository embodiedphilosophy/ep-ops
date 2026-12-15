// The monthly one-to-ones, for the Ops dashboard: who booked, with which mentor, when, the Zoom link, and what they wrote when they booked
// (Calendly's invitee question, or the note they added on their page if the booking had none). Jacob's event type and each guest mentor's
// (Settings → Sahṛdaya Upāya → One-to-one mentors, lib/mentee/mentors.js) are read together. Read only, except cancelling (app/api/ops/one-to-ones).
import { upcomingBookings, calendlyConfigured, eventTypeFor } from '../mentee/calendly';
import { bookingNotes, menteeAvailable } from '../mentee/store';
import { readTab } from '../mentee/content';
import { MENTORS_TAB, allMentors } from '../mentee/mentors';
import config from '../../data/mentee.json';

const lower = s => String(s || '').trim().toLowerCase();

// Every mentor with the Calendly event type behind their booking link ('' if the link isn't on EP's Calendly account)
export async function mentorsWithTypes() {
  const rows = await readTab(MENTORS_TAB).catch(() => []);
  return Promise.all(allMentors(rows, config).map(async m => ({ ...m, eventType: m.eventType || await eventTypeFor(m.url).catch(() => '') })));
}

// → { configured, mentors, items: [{ uuid, start, end, name, email, joinUrl, mentor: { name, email }, summary: [{ q, a }], source }] }
// mentorEmail: only that mentor's bookings (a guest mentor's own view)
export async function oneToOnes({ days = 60, now = Date.now(), mentorEmail = '' } = {}) {
  if (!calendlyConfigured()) return { configured: false, mentors: [], items: [] };
  const mentors = await mentorsWithTypes();
  const mine = mentorEmail ? mentors.filter(m => m.email === lower(mentorEmail)) : mentors;
  const byType = Object.fromEntries(mentors.filter(m => m.eventType).map(m => [m.eventType, m]));
  const rows = await upcomingBookings(mine.map(m => m.eventType).filter(Boolean), { days, now });
  const missing = rows.filter(r => !r.answers.length).map(r => ({ email: r.email, uuid: r.uuid }));
  const notes = menteeAvailable() && missing.length ? await bookingNotes(missing).catch(() => ({})) : {};
  const items = rows.map(r => {
    const note = !r.answers.length ? notes[`${r.email}|${r.uuid}`] : '';
    const m = byType[r.eventType] || {};
    return { uuid: r.uuid, start: r.start, end: r.end, name: r.name, email: r.email, joinUrl: r.joinUrl, mentor: { name: m.name || '', email: m.email || '' },
      summary: r.answers.length ? r.answers : note ? [{ q: 'What they sent', a: note }] : [], source: r.answers.length ? 'calendly' : note ? 'note' : '' };
  });
  return { configured: true, mentors, items };
}
