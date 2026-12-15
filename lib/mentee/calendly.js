// The monthly one-to-ones, read from Calendly. Vercel: CALENDLY_TOKEN (a personal access token with users:read, event_types:read,
// availability:read and scheduled_events:read; availability:write lets a mentor set their open times from Ops, scheduled_events:write lets
// them cancel, event_types:write lets Ops make a new mentor's booking page). Jacob's event type is in
// data/mentee.json; a guest mentor's (Mary Reilly Nichols…) is found from their booking link on the same Calendly account (lib/mentee/mentors.js).
// If Calendly is down or the token is missing, the page just shows the booking button as before.
const BASE = (process.env.CALENDLY_API_BASE || 'https://api.calendly.com').replace(/\/$/, ''); // CALENDLY_API_BASE is for tests
export const calendlyConfigured = () => !!process.env.CALENDLY_TOKEN;

const cache = (globalThis.__epCalendlyCache ||= new Map()); // one cache for every route in this server, so a cancel shows at once
async function cached(key, ttl, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 200) for (const [k, v] of cache) if (Date.now() - v.at > 15 * 60 * 1000) cache.delete(k);
  return value;
}

async function get(path, params) {
  const res = await fetch(`${BASE}${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${process.env.CALENDLY_TOKEN}` }, cache: 'no-store' });
  if (!res.ok) throw new Error(`Calendly ${res.status}`);
  return res.json();
}
const ids = x => [...new Set((Array.isArray(x) ? x : [x]).map(v => String(v || '').trim()).filter(Boolean))];
const lowerLink = s => String(s || '').trim().toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');

const eventTypeUri = id => `${BASE}/event_types/${id}`;
const userUri = () => cached('user', 6 * 3600e3, async () => (await get('/users/me', {})).resource.uri);

// The account's event types (name, booking link, id, active), for matching a mentor's booking link to its event type
export async function eventTypes() {
  if (!calendlyConfigured()) return [];
  return cached('types', 30 * 60 * 1000, async () => {
    const d = await get('/event_types', { user: await userUri(), count: '100' });
    return (d.collection || []).map(t => ({ id: uuidOf(t.uri), name: t.name || '', url: t.scheduling_url || '', active: t.active !== false, minutes: t.duration || 0 }));
  });
}
// The event type behind a booking link (https://calendly.com/embodied-philosophy/…), or '' if the account has none like it
export async function eventTypeFor(url) {
  if (!calendlyConfigured() || !url) return '';
  const t = (await eventTypes()).find(x => lowerLink(x.url) === lowerLink(url));
  return t ? t.id : '';
}

// Open times inside one window (Calendly allows at most 7 days at a time). Starts from now if the window has begun.
export async function openSlots(eventTypeId, from, to, now = Date.now(), limit = 12) {
  if (!calendlyConfigured() || !eventTypeId || !from || !to) return [];
  const start = Math.max(Date.parse(from + 'T00:00:00Z') - 24 * 3600e3, now + 60 * 1000); // a day of slack: the window is in UK evenings
  const end = Math.min(Date.parse(to + 'T00:00:00Z') + 2 * 24 * 3600e3, start + 7 * 24 * 3600e3);
  if (end <= start) return [];
  const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return cached(`slots|${eventTypeId}|${from}|${to}`, 5 * 60 * 1000, async () => {
    const d = await get('/event_type_available_times', { event_type: eventTypeUri(eventTypeId), start_time: iso(start), end_time: iso(end) });
    return (d.collection || []).filter(s => s.status === 'available' && s.start_time && /^https:\/\/calendly\.com\//.test(s.scheduling_url || ''))
      .map(s => ({ start: s.start_time, url: s.scheduling_url })).slice(0, limit);
  });
}

// What the mentee wrote when they booked: Calendly's invitee form answers ("What would you like to work on, discuss, or what are you struggling with?").
// The question is added to the event type in Calendly (Event type → Invitee questions → required). Answers come back as questions_and_answers.
export const uuidOf = uri => String(uri || '').split('/').pop();
export const summaryOf = qa => (qa || []).filter(x => x && String(x.answer || '').trim()).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(x => ({ q: String(x.question || '').trim(), a: String(x.answer).trim() }));
async function inviteesOf(uuid) {
  const d = await get(`/scheduled_events/${encodeURIComponent(uuid)}/invitees`, { count: '10', status: 'active' });
  return (d.collection || []).map(i => ({ name: i.name || '', email: String(i.email || '').toLowerCase(), answers: summaryOf(i.questions_and_answers), reschedule: i.reschedule_url || '' }));
}

// The mentee's next booked one-to-one, if any, with any of the mentors' event types (one id or a list; matched on their email; short cache)
export async function bookedFor(eventTypeId, email, now = Date.now()) {
  const types = ids(eventTypeId).map(eventTypeUri);
  if (!calendlyConfigured() || !types.length || !email) return null;
  return cached(`booked|${email}|${types.join(',')}`, 2 * 60 * 1000, async () => {
    const d = await get('/scheduled_events', { user: await userUri(), invitee_email: String(email).toLowerCase(), min_start_time: new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z'), status: 'active', sort: 'start_time:asc', count: '10' });
    const e = (d.collection || []).find(x => types.includes(x.event_type));
    if (!e) return null;
    const uuid = uuidOf(e.uri);
    const mine = (await inviteesOf(uuid).catch(() => [])).find(i => i.email === String(email).toLowerCase());
    return { start: e.start_time, url: e.location?.join_url || '', uuid, eventType: uuidOf(e.event_type), answers: mine?.answers || [] };
  });
}

// Every booked one-to-one in the next `days` days, with any of the given event types (one id or a list), with who booked and what they
// wrote, soonest first (for the Ops dashboard). Each carries its event type, so Ops can tell whose session it is. Short cache.
export async function upcomingBookings(eventTypeId, { days = 60, now = Date.now(), limit = 40 } = {}) {
  const types = ids(eventTypeId).map(eventTypeUri);
  if (!calendlyConfigured() || !types.length) return [];
  const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return cached(`upcoming|${types.join(',')}|${days}|${Math.floor(now / 60000)}`, 2 * 60 * 1000, async () => {
    const d = await get('/scheduled_events', { user: await userUri(), min_start_time: iso(now), max_start_time: iso(now + days * 86400e3), status: 'active', sort: 'start_time:asc', count: '100' });
    const events = (d.collection || []).filter(x => types.includes(x.event_type)).slice(0, limit);
    return Promise.all(events.map(async e => {
      const who = (await inviteesOf(uuidOf(e.uri)).catch(() => []))[0] || { name: '', email: '', answers: [] };
      return { uuid: uuidOf(e.uri), eventType: uuidOf(e.event_type), start: e.start_time, end: e.end_time || '', joinUrl: e.location?.join_url || '', name: who.name, email: who.email, answers: who.answers };
    }));
  });
}

// ---- A mentor's open times (Ops → One-to-ones → Your times). The event type runs on "Custom hours": no weekly hours, only the days
// and hours the mentor opens, so nothing can be booked until they do. Calendly replaces every rule on each save, so the days not
// being changed are read first and sent back as they were.
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
// → { timezone, days: { 'YYYY-MM-DD': [{ from, to }] }, weekly: true if Calendly still has weekly hours on the event type }
export async function hoursFor(eventTypeId) {
  if (!calendlyConfigured() || !eventTypeId) return null;
  const d = await get('/event_type_availability_schedules', { event_type: eventTypeUri(eventTypeId) });
  const r = (d.collection || [d.resource]).filter(Boolean)[0]?.availability_rule || {};
  const days = {};
  let weekly = false;
  for (const x of r.rules || []) {
    const iv = (x.intervals || []).filter(i => HM.test(i.from || '') && HM.test(i.to || '')).map(i => ({ from: i.from, to: i.to }));
    if (x.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(x.date || '')) days[x.date] = iv;
    else if (x.type === 'wday' && iv.length) weekly = true;
  }
  return { timezone: r.timezone || 'Europe/London', days, weekly };
}
// Set the hours for some days (an empty list closes that day); other days keep theirs; weekly hours are switched off
export async function setHours(eventTypeId, { timezone, days }) {
  if (!calendlyConfigured() || !eventTypeId) throw new Error('Calendly isn’t connected');
  const now = (await hoursFor(eventTypeId).catch(() => null)) || { days: {} };
  const merged = { ...now.days, ...days };
  const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const rules = [...WD.map(w => ({ type: 'wday', wday: w, intervals: [] })),
    ...Object.keys(merged).sort().filter(day => merged[day].length).map(day => ({ type: 'date', date: day, intervals: merged[day] }))];
  const res = await fetch(`${BASE}/event_type_availability_schedules?${new URLSearchParams({ event_type: eventTypeUri(eventTypeId) })}`, { method: 'PATCH', headers: { Authorization: `Bearer ${process.env.CALENDLY_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ availability_setting: 'host', availability_rule: { timezone, rules } }), cache: 'no-store' });
  if (res.status === 403 || res.status === 401) throw new Error('Calendly write not allowed');
  if (!res.ok) throw new Error(`Calendly ${res.status}`);
  for (const k of cache.keys()) if (/^slots\|/.test(k)) cache.delete(k);
  return true;
}

// Where a booking window stands for mentees: 'open' (times free), 'full' (times were opened and all are taken), 'soon' (the mentor
// hasn't opened any yet), or null when Calendly can't say. Shown in Circle and in Ops.
export async function windowTimes(eventTypeId, from, to, now = Date.now()) {
  if (!calendlyConfigured() || !eventTypeId || !from || !to) return null;
  if ((await openSlots(eventTypeId, from, to, now)).length) return 'open';
  const h = await hoursFor(eventTypeId).catch(() => null);
  if (!h) return null;
  return h.weekly || Object.entries(h.days).some(([d, iv]) => d >= from && d <= to && iv.length) ? 'full' : 'soon';
}

// ---- A new mentor's booking page (Settings → One-to-one mentors, a row added with no booking link). It copies an existing event type
// (Jacob's monthly 1:1): length, Zoom, colour, time steps, and the booking question if Calendly accepts it; it starts with no open hours.
// → { id, url, questions: true if the booking question was carried over }. Needs event_types:write.
async function send(method, path, body) {
  const res = await fetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${process.env.CALENDLY_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const j = await res.json().catch(() => ({}));
  if (res.status === 403 || res.status === 401) throw new Error('Calendly write not allowed');
  if (!res.ok) { const e = new Error(`Calendly ${res.status}: ${String(j.message || j.title || '').slice(0, 160)}`); e.status = res.status; throw e; }
  return j;
}
export async function copyEventType(templateId, { name, description }) {
  if (!calendlyConfigured() || !templateId) throw new Error('Calendly isn’t connected');
  const t = (await get(`/event_types/${encodeURIComponent(templateId)}`, {})).resource || {};
  const locations = (t.locations || []).map(l => ({ kind: l.kind, ...(l.location ? { location: l.location } : {}), ...(l.additional_info ? { additional_info: l.additional_info } : {}) })).filter(l => l.kind);
  const base = { owner: await userUri(), name: String(name).slice(0, 55), active: true, description: String(description || '').slice(0, 2000), duration: t.duration || 45,
    ...(locations.length ? { locations } : {}), ...(/^#[a-f\d]{6}$/.test(t.color || '') ? { color: t.color } : {}) };
  const questions = (t.custom_questions || []).filter(q => q && q.name && q.enabled !== false)
    .map(q => ({ name: q.name, type: q.type || 'text', position: q.position ?? 0, enabled: true, required: !!q.required, answer_choices: q.answer_choices || [], include_other: !!q.include_other }));
  let made, carried = false;
  if (questions.length) {
    try { made = await send('POST', '/event_types', { ...base, custom_questions: questions }); carried = true; }
    catch (e) { if (e.status !== 400) throw e; }   // Calendly may not take questions here: make the page without them
  }
  if (!made) made = await send('POST', '/event_types', base);
  const r = made.resource || {};
  for (const k of cache.keys()) if (/^types$/.test(k)) cache.delete(k);
  return { id: uuidOf(r.uri), url: r.scheduling_url || '', questions: carried || !questions.length };
}

// Cancel a booking (Calendly emails the mentee, with the reason). Needs scheduled_events:write on the token; the error says so if it hasn't.
export async function cancelBooking(uuid, reason = '') {
  if (!calendlyConfigured() || !uuid) throw new Error('Calendly isn’t connected');
  const res = await fetch(`${BASE}/scheduled_events/${encodeURIComponent(uuid)}/cancellation`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.CALENDLY_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: String(reason).slice(0, 500) }), cache: 'no-store' });
  if (res.status === 403 || res.status === 401) throw new Error('Calendly write not allowed');
  if (!res.ok) throw new Error(`Calendly ${res.status}`);
  for (const k of cache.keys()) if (/^(booked|upcoming)\|/.test(k)) cache.delete(k);
  return true;
}
