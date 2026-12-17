// Program Design → Workflows: the steps each kind of program gets (the Task Templates tab), edited in Ops so nobody opens the sheet.
// One row = one step: track (the kind of program), task, assign_to, offset_days (negative = before the session), details,
// done_when (how it ticks itself off, lib/ops/autocomplete.js) and windows (planning windows; kept as it is). The daily job makes
// tasks from these rows 30 days ahead (lib/ops/tasks.js) and closes the open tasks of a step that is renamed or removed.
// Pure: no reads or writes here, so the rules can be checked on their own (scripts/ops-test/workflows.mjs).
import { RULES, ruleOf } from './autocomplete-rules.js';

export const TAB = 'Task Templates';
export const COLUMNS = ['track', 'task', 'assign_to', 'offset_days', 'details', 'done_when', 'windows'];

// Kinds of program, by track code. A track the sheet has that isn't named here shows by its Track Defaults name, else its code.
const NAMES = {
  ALL: 'Every program (teacher steps)', WSML: 'Wisdom School monthly lecture', WSQ: 'Wisdom School quarterly',
  SS: 'Sādhana School session', SSWW: 'Weekend workshop', EVENT: 'Course or special event', MM: 'Meditation Mondays',
  LRL: 'Living Room Lecture', CHIT: 'CHITHEADS Live', LAUNCH: 'Enrolment launch',
};
export const nameOf = (track, defaults = {}) => NAMES[track] || defaults[track] || track;

export const WHO = ['Teacher', 'Course Host', 'Marketing', 'Media', 'Director'];

// How a step ticks itself off, in staff words. '' = worked out from the step's wording (ruleOf).
export const DONE = {
  '': 'Worked out from the wording',
  bio: 'The teacher’s bio and headshot are on file',
  title: 'The title and description are filled in',
  blurbs: 'The three promo blurbs are in',
  readings: 'Readings are on the course page, or none are needed',
  video_id: 'The replay link is saved',
  kit_email: 'An email carrying the session’s ID is scheduled in Kit',
  teacher: 'A teacher is named on the session',
  zoom: 'The saved Zoom link opens a meeting that’s still in Zoom (or the session is in Circle)',
  reminder: 'The one-hour reminder is scheduled in Kit',
  manual: 'Someone ticks it',
};
export const doneLabel = row => {
  const set = String(row.done_when || '').trim().toLowerCase();
  if (set && DONE[set]) return DONE[set];
  return `${DONE[ruleOf(row)]} (from the wording)`;
};

export const whenLabel = d => {
  const n = Number(d) || 0;
  if (n === 0) return 'On the day';
  const a = Math.abs(n), w = a === 1 ? '1 day' : `${a} days`;
  return n < 0 ? `${w} before` : `${w} after`;
};
const PHASES = [
  [-Infinity, -36, 'Five weeks or more before'],
  [-35, -15, 'Five to three weeks before'],
  [-14, -2, 'The fortnight before'],
  [-1, 0, 'The day before and the day'],
  [1, Infinity, 'After'],
];
export const phaseOf = d => { const n = Number(d) || 0; return PHASES.find(([a, b]) => n >= a && n <= b)[2]; };

// rows: [{ row, values }] from the tab → [{ track, name, steps: [{ row, ...values }] }], each kind's steps in date order
export function groupWorkflows(rows, { tracks = [], defaults = {} } = {}) {
  const by = new Map([...new Set(['ALL', ...tracks.map(t => String(t).toUpperCase())])].map(t => [t, []]));
  for (const r of rows) {
    const v = r.values || {}, t = String(v.track || '').trim().toUpperCase();
    if (!t || !String(v.task || '').trim()) continue;
    if (!by.has(t)) by.set(t, []);
    by.get(t).push({ row: r.row, ...v, track: t });
  }
  return [...by.entries()].map(([track, steps]) => ({
    track, name: nameOf(track, defaults),
    steps: steps.sort((a, b) => (Number(a.offset_days) || 0) - (Number(b.offset_days) || 0) || a.row - b.row),
  }));
}

// Steps most kinds of program should have that the sheet never had (Jake, 17 Dec 2026): offered one click each on the Workflows
// page, for kinds that run live sessions, until the kind has a step of that name
export const SUGGESTED = [
  { task: 'Invite a teacher', assign_to: 'Director', offset_days: '-60', done_when: 'teacher' },
  { task: 'Plan the social posts', assign_to: 'Marketing', offset_days: '-14', done_when: 'manual' },
  { task: 'Check the Zoom link', assign_to: 'Course Host', offset_days: '-3', done_when: 'zoom' },
  { task: 'Approve the one-hour reminder', assign_to: 'Course Host', offset_days: '-1', done_when: 'reminder' },
  { task: 'Choose a Reel from the recording', assign_to: 'Marketing', offset_days: '3', done_when: 'manual' },
];
export const suggestionsFor = kind => ['ALL', 'LAUNCH'].includes(kind.track) ? []
  : SUGGESTED.filter(x => !kind.steps.some(st => slug(st.task) === slug(x.task)));

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

// A step as typed → { values } or { errors }. others: the kind's other steps (a name must be its own: tasks are matched by name)
export function checkStep(input, { tracks = [], others = [] } = {}) {
  const errors = {}, values = {};
  const track = String(input.track ?? '').trim().toUpperCase();
  if (!['ALL', ...tracks.map(t => String(t).toUpperCase())].includes(track)) errors.track = 'Pick a kind of program';
  values.track = track;
  const task = String(input.task ?? '').replace(/\s+/g, ' ').trim();
  if (!task) errors.task = 'Say what the step is';
  else if (task.length > 140) errors.task = 'Keep it under 140 characters';
  else if (others.some(o => slug(o.task) === slug(task))) errors.task = 'This kind of program already has a step with that name';
  values.task = task;
  const who = String(input.assign_to ?? '').trim();
  if (!who) errors.assign_to = 'Say who does it';
  else if (who.length > 60) errors.assign_to = 'Keep it short: a role or a name';
  values.assign_to = who;
  const raw = String(input.offset_days ?? '').trim();
  if (!/^-?\d{1,3}$/.test(raw) || Math.abs(Number(raw)) > 365) errors.offset_days = 'A whole number of days, up to 365';
  values.offset_days = String(Number(raw) || 0);
  values.details = String(input.details ?? '').trim().slice(0, 1000);
  const done = String(input.done_when ?? '').trim().toLowerCase();
  if (done && !RULES.includes(done)) errors.done_when = 'Pick how it ticks itself off';
  values.done_when = done;
  return Object.keys(errors).length ? { errors } : { values };
}

// ---- Launch playbooks (the Playbooks tab, lib/ops/launches.js): the run-up before a program starts, counted from its key dates ----
// Each kind of program's usual playbook (the launch wizard's own choice, lib/ops/launchprefill.js, by track)
export const PLAYBOOK_FOR = { CHIT: 'PB-chitheads', LRL: 'PB-lecture', WSML: 'PB-lecture', WSQ: 'PB-lecture', EVENT: 'PB-course', SSWW: 'PB-workshop', SS: 'PB-ss-term', LAUNCH: 'PB-ss-term' };
export const STEP_TYPES = { email: 'Email', social: 'Social post', page: 'Landing page', task: 'Task' };
export const anchorName = (pb, key) => (pb.anchors || []).find(a => a[0] === key)?.[1] || key;
export const pbWhen = (pb, st) => {
  const n = Number(st.days) || 0, a = anchorName(pb, st.anchor);
  return n === 0 ? `On ${a.toLowerCase()}` : `${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} ${n < 0 ? 'before' : 'after'} ${a.toLowerCase()}`;
};
// The steps in the order they happen: by key date as the playbook lists them, then by days
export const pbOrdered = pb => (pb.steps || []).map((st, i) => ({ ...st, i }))
  .sort((a, b) => (pb.anchors || []).findIndex(x => x[0] === a.anchor) - (pb.anchors || []).findIndex(x => x[0] === b.anchor) || (Number(a.days) || 0) - (Number(b.days) || 0) || a.i - b.i);

// A playbook step as typed → { value } or { errors }
export function checkPbStep(input, pb) {
  const errors = {}, keys = (pb.anchors || []).map(a => a[0]);
  const step = String(input.step ?? '').replace(/\s+/g, ' ').trim();
  if (!step) errors.step = 'Say what the step is'; else if (step.length > 120) errors.step = 'Keep it under 120 characters';
  const type = String(input.type ?? '');
  if (!STEP_TYPES[type]) errors.type = 'Pick what kind of step it is';
  const anchor = String(input.anchor ?? '');
  if (!keys.includes(anchor)) errors.anchor = 'Pick the date it counts from';
  const raw = String(input.days ?? '').trim();
  if (!/^-?\d{1,3}$/.test(raw) || Math.abs(Number(raw)) > 365) errors.days = 'A whole number of days, up to 365';
  const time = String(input.time ?? '').trim();
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) errors.time = 'A time like 09:00 (Eastern)';
  if (Object.keys(errors).length) return { errors };
  const { i, ...rest } = input;
  return { value: { ...rest, type, step, anchor, days: Number(raw), ...(type === 'email' ? { time: time || '09:00' } : {}) } };
}
