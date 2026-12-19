// Teacher asks from Workflows (lib/ops/teacherasks.js, the ask_days rules in lib/ops/workflows.js and lib/ops/kindsteps.js), no network:
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/teacher-asks.mjs
import { teacherAsksFor, teacherAskEmail, teacherAskMails, askDates } from '../../lib/ops/teacherasks.js';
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

// With the reminder log: each email once, and a teacher named late is caught up
const log = new Set();
const sent = (e, stage, who) => log.has(`${e}|${stage}|${who}`);
const runL = (tasks, day) => teacherAsksFor({ tasks, cal, src, day, sent }).map(a => `${a.kind}:${a.who}:${a.ev.id}`);
const markAll = (tasks, day) => teacherAsksFor({ tasks, cal, src, day, sent }).forEach(a => a.stages.forEach(st => log.add(`${a.ev.id}|${st}|${a.who}`)));
t('log: first email on its day', runL([mine], '2027-01-16'), ['ask:Mary Reilly Nichols:E200']);
markAll([mine], '2027-01-16');
t('log: not again the next day', runL([mine], '2027-01-17'), []);
t('log: deadline email on the due day', runL([mine], '2027-02-01'), ['due:Mary Reilly Nichols:E200']);
markAll([mine], '2027-02-01');
t('log: nothing after both went', runL([mine], '2027-02-03'), []);
log.clear();
t('log: named after the first email’s day, before the deadline: asked', runL([mine], '2027-01-25'), ['ask:Mary Reilly Nichols:E200']);
t('log: named after the deadline: one past-due email', runL([mine], '2027-02-05'), ['late:Mary Reilly Nichols:E200']);
markAll([mine], '2027-02-05');
t('log: and not again', runL([mine], '2027-02-06'), []);
log.clear();
t('log: named on the due day: the deadline email only', teacherAsksFor({ tasks: [mine], cal, src, day: '2027-02-01', sent }).map(a => [a.kind, a.stages.length]), [['due', 2]]);

// The emails
const W = DEFAULTS, base = 'https://ops.example', step0 = src.for(ev)[0];
const one = k => teacherAskMails([{ kind: k, task: mine, ev, step: step0, due: '2027-02-01' }], { name: 'Mary Reilly Nichols', words: W, base });
t('first email subject', one('ask')[0].subject, 'For Meditation Monday: Send session title and short description');
t('first email asks politely, lower case step, with the deadline', /please send session title and short description as soon as you can/.test(one('ask')[0].html) && /Hi Mary/.test(one('ask')[0].html) && /Mon, Feb 1/.test(one('ask')[0].html), true);
t('deadline email subject', one('due')[0].subject, 'Due today for Meditation Monday: Send session title and short description');
t('past due email names the deadline', /usually ask for this by Mon, Feb 1/.test(one('late')[0].html), true);
// Behind on several: one email for all of them
const ev3 = { id: 'E202', title: 'Meditation Monday', date: '2027-03-01', track: 'MM', teachers: 'Mary Reilly Nichols' };
const cal3 = [ev, ev3];
const mine3 = task('E202', TD, 'Mary Reilly Nichols', { due: '2027-02-15' });
const items = teacherAsksFor({ tasks: [mine, mine3], cal: cal3, src, day: '2027-02-05', sent: () => false });
t('a late teacher with two waiting: two items, one past due', items.map(a => `${a.kind}:${a.ev.id}`), ['late:E200', 'ask:E202']);
const r = teacherAskMails(items, { name: 'Mary Reilly Nichols', words: W, base });
t('they go in ONE email', r.length, 1);
t('round-up subject', r[0].subject, 'Mary, 2 things we need for your sessions');
t('round-up says one is past due and lists both, past due first', /One is already past due/.test(r[0].html) && r[0].html.indexOf('was due') < r[0].html.indexOf('due by'), true);
t('the onboarding preview builds the same email', teacherAskEmail({ kind: 'ask', task: mine, ev, step: step0, name: 'Mary', words: W, base }).subject, one('ask')[0].subject);

// The editor's rules
const baseStep = { track: 'MM', task: TD, assign_to: 'Teacher', offset_days: '-14', anchor: 'Each event' };
t('ask 30, due 14: fine', checkStep({ ...baseStep, ask_days: '30' }, { tracks: ['MM'] }).values?.ask_days, 30);
t('blank: no emails', checkStep({ ...baseStep, ask_days: '' }, { tracks: ['MM'] }).values?.ask_days, '');
t('first email after the deadline: refused', !!checkStep({ ...baseStep, ask_days: '10' }, { tracks: ['MM'] }).errors?.ask_days, true);
t('only teacher steps', !!checkStep({ ...baseStep, assign_to: 'Floss', ask_days: '30' }, { tracks: ['MM'] }).errors?.ask_days, true);
t('label', askLabel({ ...baseStep, ask_days: '30' }), 'First email 30 days before, deadline email 14 days before, unless it’s in');

console.log(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);
