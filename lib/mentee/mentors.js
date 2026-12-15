// Who holds the monthly one-to-ones, and when (Ops → Settings → Sahṛdaya Upāya → One-to-one mentors; tab "Mentee Mentors").
// One row per mentor and stretch of time: a row with From/To dates covers those days (e.g. Mary Reilly Nichols for January);
// a row with no dates is the usual mentor. With no rows at all it is Jacob, on the booking link in data/mentee.json.
// Pure, and a copy of the same file in ep-website (the mentee page reads the same tab): change both.
export const MENTORS_TAB = 'Mentee Mentors';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const shown = r => !/^(false|no|hide)$/i.test(String(r.publish || '').trim());
const lower = s => String(s || '').trim().toLowerCase();
export const sameLink = (a, b) => !!a && !!b && lower(a).replace(/[?#].*$/, '').replace(/\/+$/, '') === lower(b).replace(/[?#].*$/, '').replace(/\/+$/, '');

export const defaultMentor = config => ({ name: 'Jacob Kyle', email: 'jacob@embodiedphilosophy.com', from: '', to: '', url: config?.booking_url || '', eventType: config?.calendly_event_type || '', note: '' });

// The rows as mentors (hidden rows and rows with no booking link left out)
export function mentorList(rows) {
  return (rows || []).filter(r => shown(r) && String(r.booking_url || '').trim()).map(r => ({
    name: String(r.mentor || '').trim(), email: lower(r.email), from: DAY.test(r.from || '') ? r.from : '', to: DAY.test(r.to || '') ? r.to : '',
    url: String(r.booking_url).trim(), eventType: String(r.event_type || '').trim(), note: String(r.note || '').trim(),
  }));
}

// The mentor on a given day: a dated row covering it (the one that started last), else the usual mentor, else Jacob
export const mentorOn = (rows, day, config) => mentorOnList(mentorList(rows), day, config);
// The same, from a list already made by mentorList (or allMentors)
export function mentorOnList(list, day, config) {
  const dated = list.filter(m => (m.from || m.to) && (!m.from || m.from <= day) && (!m.to || day <= m.to)).sort((a, b) => (b.from || '').localeCompare(a.from || ''));
  return dated[0] || list.find(m => !m.from && !m.to) || defaultMentor(config);
}

// Every mentor whose bookings Ops should read: the rows, plus Jacob's own event type if no row names it
export function allMentors(rows, config) {
  const list = mentorList(rows), d = defaultMentor(config);
  return list.some(m => sameLink(m.url, d.url) || lower(m.email) === d.email) ? list : [d, ...list];
}

export const firstName = m => String(m?.name || 'Jacob').split(/\s+/)[0] || 'Jacob';

// What a mentor typed as their open times, checked: { days: { 'YYYY-MM-DD': [{ from, to }] } } or { error } in plain words.
// Days must fall in the mentor's dates (if they have them) and not be in the past; hours are HH:MM, from before to, no overlaps.
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function cleanHours(input, { from = '', to = '', today = '' } = {}) {
  const days = {};
  for (const [day, list] of Object.entries(input || {})) {
    if (!DAY.test(day)) return { error: `“${day}” isn’t a date.` };
    if (today && day < today) return { error: `${day} has already passed.` };
    if ((from && day < from) || (to && day > to)) return { error: `${day} is outside your one-to-one dates (${from || '…'} to ${to || '…'}).` };
    const iv = (Array.isArray(list) ? list : []).filter(i => i && (i.from || i.to)).map(i => ({ from: String(i.from || '').trim(), to: String(i.to || '').trim() }));
    if (iv.length > 6) return { error: `${day}: six stretches of time at most.` };
    for (const i of iv) if (!HM.test(i.from) || !HM.test(i.to) || i.from >= i.to) return { error: `${day}: each stretch needs a start before its end, like 18:00 to 21:00.` };
    iv.sort((a, b) => a.from.localeCompare(b.from));
    for (let k = 1; k < iv.length; k++) if (iv[k].from < iv[k - 1].to) return { error: `${day}: two stretches overlap.` };
    days[day] = iv;
  }
  return { days };
}
