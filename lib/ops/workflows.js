// Tasks & Workflows → Workflows: the steps each kind of program gets, edited in Ops so nobody opens the sheet. The steps live on the
// Workflows tab (lib/ops/workflowstab.js reads and writes it); Task Templates is a FILTER over that tab and is never written.
// One step: track (the kind of program), task, assign_to (Owner), offset_days (negative = before the session), phase, anchor
// (Each event / Term start / Month start), only_if (event name contains), details, active. Active steps counted from each event,
// with no "only if", go to the dashboard and calendar: the daily job makes their tasks 30 days ahead (lib/ops/tasks.js) and
// closes the open tasks of a step that is renamed or switched off. How a step ticks itself off comes from its wording (ruleOf).
// Pure: no reads or writes here, so the rules can be checked on their own (scripts/ops-test/workflows.mjs).
import { ruleOf } from './autocomplete-rules.js';

// Kinds of program, by track code. A track the sheet has that isn't named here shows by its Track Defaults name, else its code.
const NAMES = {
  ALL: 'Every program (teacher steps)', WSML: 'Wisdom School monthly lecture', WSQ: 'Wisdom School quarterly',
  SS: 'Sādhana School session', SSWW: 'Weekend workshop', EVENT: 'Course or special event', MM: 'Meditation Mondays',
  LRL: 'Living Room Lecture', CHIT: 'CHITHEADS Live', LAUNCH: 'Enrolment launch',
};
// custom: names staff gave on Tasks & Workflows (lib/ops/workflownames.js), which win
export const nameOf = (track, defaults = {}, custom = {}) => custom[track] || NAMES[track] || defaults[track] || track;
export const builtInName = (track, defaults = {}) => NAMES[track] || defaults[track] || track;

// The Owner options when the tab's own list (its column P) can't be read
export const WHO = ['Teacher', 'Course Host', 'Jacob', 'Irene', 'Floss', 'Rebecka', 'Ichha', 'Jacob + Rebecka', 'Automatic'];
// A step nobody does: a system runs it (Make, Kit, Zoom, Ops). It's in the workflow so the whole recipe is in one place (Jake, 18 Dec 2026:
// "technological workflows are also outlined here, like when a recording is processed and posted from Zoom to Circle"), and makes no task.
export const AUTOMATIC = 'Automatic';
export const isAutomatic = st => /^automatic\b/i.test(String(st?.assign_to || '').trim());
export const PHASE_NAMES = ['Plan', 'Faculty', 'Build', 'Promote', 'Deliver', 'Follow-up'];
// Whole program: once per program, on its first session (lib/ops/kindsteps.js)
export const ANCHORS = ['Each event', 'Whole program', 'Term start', 'Month start'];
export const CADENCES = ['All', 'Weekly', 'Monthly', 'Quarterly', 'Annual'];
// Where a step's tasks go, from the tab's Goes to column
export const reachOf = st => !st.active ? 'Off' : st.goes_to === 'Dashboard + calendar' ? 'Makes tasks' : st.goes_to === 'Calendar only' ? 'Calendar only' : st.goes_to || 'Makes tasks';

// How a step ticks itself off, in staff words, from its wording (ruleOf)
export const DONE = {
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
export const doneLabel = row => isAutomatic(row) ? 'Runs by itself' : DONE[ruleOf({ task: row.task })];

export const whenLabel = d => {
  const n = Number(d) || 0;
  if (n === 0) return 'On the day';
  const a = Math.abs(n), w = a === 1 ? '1 day' : `${a} days`;
  return n < 0 ? `${w} before` : `${w} after`;
};
// The teacher emails a step sends (ask_days, lib/ops/teacherasks.js), in staff words
export const askLabel = st => {
  const a = Number(st?.ask_days) || 0;
  if (!a || !/^teacher$/i.test(String(st?.assign_to || '').trim())) return '';
  return `First email ${a} days before, deadline email ${Math.abs(Number(st.offset_days) || 0)} days before, unless it’s in`;
};
// Where a step starts: its first email to the teacher if it has one, else its own day (for ordering and the phase headings)
export const startOf = st => askLabel(st) ? -Number(st.ask_days) : Number(st.offset_days) || 0;
const PHASES = [
  [-Infinity, -36, 'Five weeks or more before'],
  [-35, -15, 'Five to three weeks before'],
  [-14, -2, 'The fortnight before'],
  [-1, 0, 'The day before and the day'],
  [1, Infinity, 'After'],
];
export const phaseOf = d => { const n = Number(d) || 0; return PHASES.find(([a, b]) => n >= a && n <= b)[2]; };

// steps: [{ row, track, task, … }] from the Workflows tab → [{ track, name, steps }], each kind's steps in date order (off ones too)
export function groupWorkflows(steps, { tracks = [], defaults = {}, custom = {} } = {}) {
  const by = new Map([...new Set(['ALL', ...tracks.map(t => String(t).toUpperCase())])].map(t => [t, []]));
  for (const st of steps) {
    const t = String(st.track || '').trim().toUpperCase();
    if (!t || !String(st.task || '').trim()) continue;
    if (!by.has(t)) by.set(t, []);
    by.get(t).push({ ...st, track: t });
  }
  return [...by.entries()].map(([track, steps]) => ({
    track, name: nameOf(track, defaults, custom), builtIn: builtInName(track, defaults),
    steps: steps.sort((a, b) => startOf(a) - startOf(b) || (Number(a.offset_days) || 0) - (Number(b.offset_days) || 0) || a.row - b.row),
  }));
}

// Steps most kinds of program should have that the sheet never had (Jake, 17 Dec 2026): offered one click each on the Workflows
// page, for kinds that run live sessions, until the kind has a step of that name
export const SUGGESTED = [
  { task: 'Invite a teacher', assign_to: 'Jacob', offset_days: '-60', phase: 'Faculty' },
  { task: 'Plan the social posts', assign_to: 'Jacob + Rebecka', offset_days: '-14', phase: 'Promote' },
  { task: 'Check the Zoom link', assign_to: 'Course Host', offset_days: '-3', phase: 'Deliver' },
  { task: 'Approve the one-hour reminder', assign_to: 'Course Host', offset_days: '-1', phase: 'Deliver' },
  { task: 'Choose a Reel from the recording', assign_to: 'Jacob + Rebecka', offset_days: '3', phase: 'Follow-up' },
  // The automations already running, so each kind's recipe shows them (no tasks)
  { task: 'Teacher reminder emails go out', assign_to: AUTOMATIC, offset_days: '-7', phase: 'Deliver', details: 'Ops emails the session’s teachers a week before, the day before and on the day, with the Zoom link.' },
  { task: 'One-hour reminder email goes out', assign_to: AUTOMATIC, offset_days: '0', phase: 'Deliver', details: 'Kit sends students the reminder an hour before, as set up in Program Design.' },
  { task: 'Recording processed and posted to Circle', assign_to: AUTOMATIC, offset_days: '1', phase: 'Follow-up', details: 'Make: the Zoom recording is trimmed, uploaded to Vimeo and posted in Circle. Ops flags it on This Week if it isn’t posted within 24 hours.' },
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
  values.offset_days = Number(raw) || 0;
  values.details = String(input.details ?? '').trim().slice(0, 1000);
  const phase = String(input.phase ?? '').trim();
  if (phase && !PHASE_NAMES.includes(phase)) errors.phase = 'Pick a phase';
  values.phase = phase;
  const anchor = String(input.anchor ?? '').trim() || 'Each event';
  if (!ANCHORS.includes(anchor)) errors.anchor = 'Pick what it counts from';
  values.anchor = anchor;
  values.only_if = String(input.only_if ?? '').trim().slice(0, 80);
  // Ask the teacher (Jake, 19 Dec 2026): a Teacher step can email the session's teacher some days before it's due ("send this as soon as you
  // can"), then again on the day it's due, each only while it's still not done. Blank = no emails. Days before the session, earlier than the due date.
  const ask = String(input.ask_days ?? '').trim();
  if (ask) {
    if (!/^\d{1,3}$/.test(ask) || Number(ask) < 1 || Number(ask) > 365) errors.ask_days = 'A whole number of days before the session, up to 365';
    else if (!/^teacher$/i.test(who)) errors.ask_days = 'Only steps the teacher does can email the teacher';
    else if (/^-?\d{1,3}$/.test(raw) && Number(ask) <= -Number(raw)) errors.ask_days = `The first email has to come before the deadline: more than ${Math.max(0, -Number(raw))} days before the session`;
    else if (anchor !== 'Each event') errors.ask_days = 'Teacher emails go with steps counted from each session';
  }
  values.ask_days = ask ? Number(ask) : '';
  values.active = input.active === undefined ? true : input.active === true || String(input.active).toUpperCase() === 'TRUE';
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
