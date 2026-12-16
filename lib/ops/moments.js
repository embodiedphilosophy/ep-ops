// Events that belong to a program ("moments"): Enrollment opens, a launch day, a bonus session, a recording release. They are not programs of their
// own; each one is attached on purpose to the program it belongs to (Program Design › Tidy up). Only a note in the dashboard's own database
// (ops_moments); the event's row on the Master Schedule is untouched. Pure helpers.

export const KINDS = [['enrollment', 'Enrollment opens'], ['launch', 'Launch day'], ['bonus', 'Bonus session'], ['release', 'Recording release'], ['other', 'Other event']];
// custom: event types added by staff ([id, label]), kept beside the built-in ones
export const kindLabel = (k, custom = []) => ([...KINDS, ...custom].find(x => x[0] === k) || [])[1] || 'Event';
export const kindIdFor = label => `c-${String(label || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)}`;

const lower = s => String(s || '').toLowerCase().trim();
const STOP = new Set(['with', 'from', 'live', 'session', 'sessions', 'opens', 'open', 'enrollment', 'enrolment', 'program', 'school', 'the', 'and', 'for', 'launch']);
const tokens = s => new Set(lower(s).replace(/[^a-zāīūṛṣśñ0-9 ]/gi, ' ').split(/\s+/).filter(w => w.length > 3 && !STOP.has(w)));
const days = (a, b) => (Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5;
export const looksEnrollment = t => /enrol?l?ment opens/i.test(String(t || ''));

// Why an event may not be attached to a program, or '' when it can. programs: [{ series }]; moments: [{ sid }]; isSession: the event already belongs to a series
export function momentProblem({ program, kind, programs = [], isSession = false, custom = [] }) {
  if (![...KINDS, ...custom].some(x => x[0] === kind)) return 'Pick what kind of event it is.';
  if (isSession) return 'This is already a session of a program.';
  if (!programs.some(p => lower(p.series) === lower(program))) return 'That program isn’t set up yet.';
  return '';
}

// A suggested program for an event with none: Enrollment opens → the season that starts within 60 days after it; otherwise a program that
// shares two or more distinctive words with the event's title. Returns { series, kind, why } or null. programs: [{ series, title, date }]
export function suggest(row, programs) {
  const ps = programs.filter(p => p.series && p.date);
  if (looksEnrollment(row.title) && row.date) {
    const p = ps.filter(x => x.date >= row.date && days(row.date, x.date) <= 60).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (p) return { series: p.series, kind: 'enrollment', why: `Enrollment opens before ${p.title} starts on ${p.date}.` };
  }
  const mine = tokens(row.title);
  let best = null;
  for (const p of ps) { const shared = [...tokens(p.title)].filter(w => mine.has(w)); if (shared.length >= 2 && (!best || shared.length > best.n)) best = { p, n: shared.length, shared }; }
  return best ? { series: best.p.series, kind: 'other', why: `Shares “${best.shared.join('”, “')}” with ${best.p.title}.` } : null;
}

// The front page's rows with attached events folded under their program. rows carry `sid` (the event, when the row is one event) and `series`.
// An event whose program isn't on this list stays where it is.
export function attachMoments({ rows, moments }) {
  const by = new Map(moments.map(m => [m.sid, m]));
  const programs = new Set(rows.filter(r => r.series).map(r => lower(r.series)));
  const into = new Map(), top = [];
  for (const r of rows) {
    const m = r.sid && !r.series ? by.get(r.sid) : null;
    if (m && programs.has(lower(m.program))) into.set(lower(m.program), [...(into.get(lower(m.program)) || []), { ...r, kind: m.kind, kindText: m.label || '' }]);
    else top.push(r);
  }
  return top.map(r => (r.series && into.has(lower(r.series)) ? { ...r, moments: into.get(lower(r.series)) } : r));
}

// Why an entry can be hidden from Program Design and Tidy up (nothing on the schedule changes)
export const HIDE = [['not-a-program', 'Not a program'], ['cancelled', 'Cancelled']];
export const hideLabel = r => (HIDE.find(x => x[0] === r) || [])[1] || 'Hidden';
