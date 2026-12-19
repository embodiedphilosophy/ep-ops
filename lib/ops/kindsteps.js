// Which workflow steps make tasks for a session (Jake, 18 Dec 2026: "when these tasks are … added to a type of program, … when something
// is built in Program Design, these tasks will automatically be generated for that program in the same way").
//   - A session follows its kind's steps: a kind added on Tasks & Workflows (K-…, lib/ops/taskgroups.js) once its program is put in it
//     and that kind has steps of its own; otherwise its track's, as always. Steps for every program (ALL) apply either way.
//   - A step whose anchor is "Whole program" is made once per program (on its first session), counted from that session, and carries
//     the program's tag, so it shows as the program's task, not one session's.
//   - A program built in Program Design (it has a program name, plan window or launch date) gets every task at once, however far
//     ahead; other sessions (a weekly Meditation Monday) keep the rolling 30 days.
// Pure: no reads or writes here (scripts/ops-test/kind-steps.mjs checks the rules).
import { kindOfEvent, programName } from './taskgroups.js';

export const WHOLE = 'Whole program';
export const AHEAD_DESIGNED = 400; // days: a year's plan and a little more
export const designed = ev => !!(String(ev.program_name || '').trim() || String(ev.plan_window || '').trim() || String(ev.launch_date || '').trim());
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const ADDED = /^K-/i;

// tpls: Task Templates rows (the tracks' steps); wf: the Workflows tab's steps (added kinds' steps, and every step's anchor); assign: Task Groups
export function stepSource({ tpls = [], wf = [], assign = {} }) {
  // Steps that make tasks: on, named, and counted from each session or the whole program (term and month starts only show on the calendar)
  const makes = s => s.active && String(s.task || '').trim() && ['', 'Each event', WHOLE].includes(String(s.anchor || '').trim());
  const asTpl = s => ({ track: String(s.track).toUpperCase(), task: s.task, assign_to: s.assign_to, offset_days: s.offset_days, details: s.details || '', windows: '', ask_days: s.ask_days || '' });
  const added = {};
  for (const s of wf) if (ADDED.test(s.track) && makes(s)) (added[s.track.toUpperCase()] ||= []).push(asTpl(s));
  const anchor = new Map(wf.map(s => [`${String(s.track).toUpperCase()}|${slug(s.task)}`, s.anchor]));
  // When the teacher is first asked (Workflows column R; Task Templates doesn't carry it)
  const asks = new Map(wf.filter(s => s.active && Number(s.ask_days) > 0).map(s => [`${String(s.track).toUpperCase()}|${slug(s.task)}`, Number(s.ask_days)]));
  // A track's whole-program steps come from the Workflows tab itself: Task Templates (a formula over it) only carries steps for each session
  const have = new Set(tpls.map(t => `${String(t.track).toUpperCase()}|${slug(t.task)}`));
  const base = [...tpls.filter(t => !ADDED.test(String(t.track))),
    ...wf.filter(s => !ADDED.test(s.track) && s.anchor === WHOLE && makes(s) && !have.has(`${String(s.track).toUpperCase()}|${slug(s.task)}`)).map(asTpl)];
  const every = base.filter(t => String(t.track).toUpperCase() === 'ALL');
  return {
    // The kind whose steps a session follows
    kindFor(ev) { const k = kindOfEvent(ev, assign); return ADDED.test(k) && added[k]?.length ? k : String(ev.track || '').toUpperCase(); },
    for(ev) {
      const k = this.kindFor(ev);
      return [...(ADDED.test(k) ? added[k] : base.filter(t => String(t.track).toUpperCase() === k && k !== 'ALL')), ...every];
    },
    whole: t => anchor.get(`${String(t.track).toUpperCase()}|${slug(t.task)}`) === WHOLE,
    // Days before the session the teacher is first emailed for this step, or 0
    askOf: t => asks.get(`${String(t.track).toUpperCase()}|${slug(t.task)}`) || Number(t.ask_days) || 0,
  };
}

// A program's first session and name, by series (cancelled sessions are already left out of the calendar)
export function programFirsts(cal) {
  const by = {};
  for (const e of [...cal].sort((a, b) => a.date.localeCompare(b.date))) if (e.series) (by[e.series] ||= []).push(e);
  return Object.fromEntries(Object.entries(by).map(([s, evs]) => [s, { id: evs[0].id, date: evs[0].date, name: programName(evs) }]));
}
