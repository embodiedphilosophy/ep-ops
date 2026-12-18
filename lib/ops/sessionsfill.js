// Teachers › Sessions to fill (I2): every session in the next 90 days, grouped by program, with who is teaching and what is still open.
// Read only. A session's state comes from the same rules as the Programs list (lib/ops/teacherstatus.js), applied to one session at a time,
// so the two screens can never disagree.
import { statusFor } from './teacherstatus.js';

const PILL = {
  needs_teacher: { word: 'Open', cls: 'risk', note: 'No one asked yet' },
  invited_waiting: { word: 'Held · waiting', cls: 'soon' },
  added_by_hand: { word: 'Added by hand', cls: 'soon' },
  confirmed: { word: 'Confirmed', cls: 'ok' },
};
const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const TRACKS = { MM: 'Meditation Mondays', LRL: 'Living Room Lectures', WSML: 'Wisdom School Monthly Lectures', WSQ: 'Wisdom School Quarterly' };
// A program's name: its series' program name; a recurring format by its track; otherwise the title without its number or "wk 3" ("Inner Pilgrimage 2" → "Inner Pilgrimage")
// (a year is part of the name: "Meditation Resolution 2027" stays as it is; only a session number of one or two digits goes)
const stem = t => String(t || '').split(/[:—–]/)[0].replace(/\s+with\s+.*$/i, '').replace(/\s+(wk\s*)?\d{1,2}$/i, '').trim();
const norm = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// A start time as minutes, for ordering a day's sessions ("9am ET", "2:30pm", "14:00"); unknown times go last
const minutes = t => { const m = String(t || '').match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i); if (!m) return 24 * 60; let h = +m[1] % 12; if (!m[3] && +m[1] >= 12) h = +m[1]; if (/pm/i.test(m[3] || '')) h += 12; return h * 60 + (+m[2] || 0); };
const nameOf = e => (e.series && e.track !== 'MM' && e.program_name) || TRACKS[String(e.track || '').toUpperCase()] || stem(e.program_name || e.title) || e.title;
// The small coloured tag on a program's header: its track code (MM, LRL…), else the initials of its name
const codeOf = e => { const t = String(e.track || '').toUpperCase(); return TRACKS[t] ? t : nameOf(e).split(/\s+/).filter(w => /^[A-Za-zĀ-ž]/.test(w)).map(w => w[0]).join('').slice(0, 4).toUpperCase(); };
const keyOf = e => (e.series && e.track !== 'MM' ? `series:${e.series}` : `event:${e.sched_id}`);

// → { tiles: { confirmed, waiting, byHand, open, soon }, groups: [{ name, filled, total, rows: [...] }],
//     rows: every session in date order, programs mixed: [{ id, date, time, program, code, title, state, word, cls, note, who, soon, offering }] }
export function sessionsToFill(cal, { invites = [], profiles = [], signed = new Set(), today, days = 90 }) {
  const to = addDays(today, days), soonTo = addDays(today, 30), by = new Map();
  // A program's own single entry on the Schedule, beside the sessions of its series (Meditation Resolution 2027's E051 beside E202–E211),
  // is the program, not a session: it never needs a teacher of its own (Dec 18 2026)
  const seriesNames = new Set(cal.filter(e => e.series && e.program_name).map(e => norm(e.program_name)));
  for (const e of cal) {
    if (!e.sched_id || /cancel/i.test(e.status || '') || (e.end_date || e.date) < today || e.date > to) continue;
    if (!e.series && seriesNames.has(norm(e.program_name || e.title))) continue;
    const s = statusFor({ events: [e] }, { invites, profiles, signed, today });
    if (!s) continue;
    const g = by.get(nameOf(e)) || { name: nameOf(e), code: codeOf(e), rows: [] }; by.set(g.name, g);
    const open = invites.find(i => ['sent', 'asked'].includes(i.status) && i.offering === keyOf(e));
    g.rows.push({ id: e.sched_id, date: e.date, time: String(e.time || ''), program: g.name, code: g.code, title: e.public_title || e.title, state: s.state, ...PILL[s.state], note: s.state === 'needs_teacher' ? s.note : s.state === 'invited_waiting' ? `${open?.name || 'Someone'} · invited, no answer yet` : String(e.teachers || ''),
      who: String(e.teachers || ''), soon: s.state === 'needs_teacher' && e.date <= soonTo, offering: keyOf(e) });
  }
  const order = (a, b) => a.date.localeCompare(b.date) || minutes(a.time) - minutes(b.time) || a.program.localeCompare(b.program);
  const groups = [...by.values()].map(g => ({ ...g, rows: g.rows.sort(order), total: g.rows.length, filled: g.rows.filter(r => r.state === 'confirmed').length }))
    .sort((a, b) => a.rows[0].date.localeCompare(b.rows[0].date));
  const all = groups.flatMap(g => g.rows);
  return { groups, rows: [...all].sort(order), tiles: { confirmed: all.filter(r => r.state === 'confirmed').length, waiting: all.filter(r => r.state === 'invited_waiting').length,
    byHand: all.filter(r => r.state === 'added_by_hand').length, open: all.filter(r => r.state === 'needs_teacher').length, soon: all.filter(r => r.soon).length } };
}
