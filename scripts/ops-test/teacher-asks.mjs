// Teacher asks from Workflows (lib/ops/teacherasks.js, the ask_days rules in lib/ops/workflows.js and lib/ops/kindsteps.js), no network:
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/teacher-asks.mjs
import { teacherAsksFor, teacherAskEmail, askDates } from '../../lib/ops/teacherasks.js';
import { stepSource } from '../../lib/ops/kindsteps.js';
import { checkStep, askLabel } from '../../lib/ops/workflows.js';
import { DEFAULTS } from '../../lib/teachcopy-defaults.js';
let bad = 0;
const t = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };

// Meditation Mondays: title and description asked 30 days before, due 14 days before
const tpls = [{ track: 'MM', task: 'Send session title and short description', assign_to: 'Teacher', offset_days: '-14' },
  { track: 'MM', task: 'Send session theme (one line)', assign_to: 'Teacher', offset_days: '-7' }];
const wf = [{ active: true, track: 'MM', task: 'Send session title and short description', assign_to: 'Teacher', offset_days: '-14', anchor: 'Each event', ask_days: '30' },
  { active: true, track: 'MM', task: 'Send session theme (one line)', assign_to: 'Teacher', offset_days: '-7', anchor: 'Each event', ask_days: '' }];
const src = stepSource({ tpls, wf });
const ev = { id: 'E200', title: 'Meditation Monday', date: '2027-02-15', track: 'MM', teachers: 'Mary Reilly Nichols' };
const ev2 = { id: 'E201', title: 'Meditation Monday', date: '2027-02-22', track: 'MM', teachers: 'Tova Olsson' };
const cal = [ev, ev2];
t('the step knows its ask', src.askOf(src.for(ev)[0]), 30);
t('a step without one has none', src.askOf(src.for(ev)[1]), 0);
t('dates', askDates(ev, src.for(ev)[0], 30), { due: '2027-02-01', ask: '2027-01-16' });

const task = (evId, step, who, extra = {}) => ({ id: `${evId}-${step}`, name: `${step} — Meditation Monday (x)`, labels: [who], completed: false, due: extra.due,
  description: `[ep:${evId}:${step.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}:${who.toLowerCase().replace(/[^a-z0-9]+/g, '-')}]`, createdAt: extra.createdAt || '2026-12-01T13:00:00Z', ...extra });
const TD = 'Send session title and short description';
const mine = task('E200', TD, 'Mary Reilly Nichols', { due: '2027-02-01' });
const theirs = task('E201', TD, 'Tova Olsson', { due: '2027-02-08' });
const theme = task('E200', 'Send session theme (one line)', 'Mary Reilly Nichols', { due: '2027-02-08' });
const run = (tasks, day) => teacherAsksFor({ tasks, cal, src, day }).map(a => `${a.kind}:${a.who}:${a.ev.id}`);

t('ask day: only that session’s teacher', run([mine, theirs, theme], '2027-01-16'), ['ask:Mary Reilly Nichols:E200']);
t('a quiet day in between', run([mine, theirs, theme], '2027-01-20'), []);
t('due day', run([mine, theirs, theme], '2027-02-01'), ['due:Mary Reilly Nichols:E200']);
t('done before the ask: nothing', run([{ ...mine, completed: true }], '2027-01-16'), []);
t('done before it’s due: no due email', run([{ ...mine, completed: true }], '2027-02-01'), []);
t('the other teacher on her own dates', run([mine, theirs], '2027-01-23'), ['ask:Tova Olsson:E201']);
t('steps without an ask send nothing', run([theme], '2027-02-08'), []);
t('due date moved on the task wins', run([{ ...mine, due: '2027-02-03' }], '2027-02-03'), ['due:Mary Reilly Nichols:E200']);
t('named late: asked the morning the task is made', run([{ ...mine, createdAt: '2027-01-25T12:00:00Z' }], '2027-01-25'), ['ask:Mary Reilly Nichols:E200']);
t('named late, but not made today: no repeat', run([{ ...mine, createdAt: '2027-01-24T12:00:00Z' }], '2027-01-25'), []);
t('nobody named yet: nothing', run([task('E200', TD, 'Teacher (unassigned)', { due: '2027-02-01' })], '2027-01-16'), []);
t('a host-only task is not a teacher step', run([task('E200', 'Check the Zoom link', 'Floss', { due: '2027-02-12' })], '2027-01-16'), []);

const m = teacherAskEmail({ kind: 'ask', task: mine, ev, step: src.for(ev)[0], name: 'Mary Reilly Nichols', words: DEFAULTS, base: 'https://ops.example' });
t('ask subject', m.subject, 'For Meditation Monday: Send session title and short description');
t('ask body asks politely, lower case step', /please send session title and short description as soon as you can/.test(m.html) && /Hi Mary/.test(m.html), true);
t('ask body gives the due date', /Mon, Feb 1/.test(m.html), true);
const d = teacherAskEmail({ kind: 'due', task: mine, ev, step: src.for(ev)[0], name: 'Mary', words: DEFAULTS, base: 'https://ops.example' });
t('due subject', d.subject, 'Due today for Meditation Monday: Send session title and short description');

// The editor's rules
const base = { track: 'MM', task: TD, assign_to: 'Teacher', offset_days: '-14', anchor: 'Each event' };
t('ask 30, due 14: fine', checkStep({ ...base, ask_days: '30' }, { tracks: ['MM'] }).values?.ask_days, 30);
t('blank: no emails', checkStep({ ...base, ask_days: '' }, { tracks: ['MM'] }).values?.ask_days, '');
t('ask after it’s due: refused', !!checkStep({ ...base, ask_days: '10' }, { tracks: ['MM'] }).errors?.ask_days, true);
t('only teacher steps', !!checkStep({ ...base, assign_to: 'Floss', ask_days: '30' }, { tracks: ['MM'] }).errors?.ask_days, true);
t('label', askLabel({ ...base, ask_days: '30' }), 'Emails the teacher 30 days before, and again on the due day, unless it’s done');

console.log(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);
