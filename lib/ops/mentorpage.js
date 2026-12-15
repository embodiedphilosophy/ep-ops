// A new guest mentor's Calendly booking page, made when a row is added in Settings → Sahṛdaya Upāya → One-to-one mentors with no
// booking link (app/api/ops/site). A copy of Jacob's monthly 1:1 (length, Zoom, the booking question where Calendly allows), named for
// the mentor, switched on, with every hour closed: nobody can book until the mentor opens times (One-to-ones → Your times).
import { copyEventType, setHours, calendlyConfigured, eventTypes } from '../mentee/calendly';
import config from '../../data/mentee.json';

const first = name => String(name || '').trim().split(/\s+/)[0] || 'your mentor';
export const pageName = mentor => `Sahṛdaya Upāya · 1:1 with ${String(mentor).trim()}`;
export const pageText = mentor => `Your one-on-one with ${String(mentor).trim()}, guest mentor for the Sahṛdaya Upāya Mentorship. Choose one of the times ${first(mentor)} has opened this month (shown in your own time zone). Bring a question from your practice, your teaching, or the month's material. If you need to reschedule, use the link in your confirmation email at least 24 hours ahead.`;

// → { url, note } (url '' when nothing was made; note says what happened, in words staff can act on)
export async function makeBookingPage(mentor) {
  if (!String(mentor || '').trim()) return { url: '', note: '' };
  if (!calendlyConfigured()) return { url: '', note: 'Calendly isn’t connected to Ops yet (CALENDLY_TOKEN), so no booking page was made. Add its link here once it exists.' };
  // Already made (the row was saved before, or the page was made by hand with this name): use it, never a second one
  const same = (await eventTypes().catch(() => [])).find(t => t.name.trim().toLowerCase() === pageName(mentor).toLowerCase() && t.url);
  if (same) return { url: same.url, note: `${first(mentor)}’s booking page already exists in Calendly; Ops added its link.` };
  let made;
  try { made = await copyEventType(config.calendly_event_type, { name: pageName(mentor), description: pageText(mentor) }); }
  catch (e) {
    console.error('mentor booking page', e.message);
    return { url: '', note: /write not allowed/.test(e.message)
      ? 'Ops couldn’t make the booking page: the Calendly key in Ops can’t create event types. Jacob can make a new key that also has event_types:write; until then, make the page in Calendly and paste its link here.'
      : 'Calendly didn’t make the booking page just now. Save the row again in a minute, or make the page in Calendly and paste its link here.' };
  }
  let closed = true;
  try { await setHours(made.id, { timezone: 'Europe/London', days: {} }); } catch (e) { closed = false; console.error('mentor booking page hours', e.message); }
  const notes = [`Made ${first(mentor)}’s booking page in Calendly and added its link.`];
  notes.push(closed ? `It has no open times yet: ${first(mentor)} opens them under One-to-ones › Your times.` : 'Ops couldn’t close its hours (the Calendly key needs availability:write), so it has Calendly’s default weekly hours until the times are set under One-to-ones.');
  if (!made.questions) notes.push('Calendly didn’t copy the booking question (“What would you like to work on…”); add it to the page in Calendly if you want it.');
  return { url: made.url, note: notes.join(' ') };
}
