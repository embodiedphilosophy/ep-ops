// Which workflow steps make tasks for a session (lib/ops/kindsteps.js), no network:
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/kind-steps.mjs
import { stepSource, programFirsts, designed } from '../../lib/ops/kindsteps.js';
import { orphans } from '../../lib/ops/tasks.js';
import { isAutomatic, doneLabel, SUGGESTED } from '../../lib/ops/workflows.js';
let bad = 0;
const t = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const tpls = [
  { track: 'SS', task: 'Upload readings', assign_to: 'Teacher', offset_days: '-7' },
  { track: 'SS', task: 'Check the Zoom link', assign_to: 'Course Host', offset_days: '-3' },
  { track: 'ALL', task: 'Send bio and headshot', assign_to: 'Teacher', offset_days: '-30' },
];
const wf = [
  { active: true, track: 'K-SS', task: 'Plan the season', assign_to: 'Jacob', offset_days: '-60', anchor: 'Whole program' },
  { active: true, track: 'K-SS', task: 'Send the week’s practice', assign_to: 'Floss', offset_days: '-2', anchor: 'Each event' },
  { active: false, track: 'K-SS', task: 'Off step', assign_to: 'Floss', offset_days: '-2', anchor: 'Each event' },
  { active: true, track: 'K-SS', task: 'Month note', assign_to: 'Floss', offset_days: '0', anchor: 'Month start' },
  { active: true, track: 'SS', task: 'Season budget', assign_to: 'Jacob', offset_days: '-45', anchor: 'Whole program' },
  { active: true, track: 'SS', task: 'Upload readings', assign_to: 'Teacher', offset_days: '-7', anchor: 'Each event' },
];
const kali = [{ id: 'k1', date: '2027-02-03', track: 'SS', series: 'kali', title: 'Kālī wk 1' }, { id: 'k2', date: '2027-02-10', track: 'SS', series: 'kali', title: 'Kālī wk 2' }];
const other = { id: 'o1', date: '2027-03-03', track: 'SS', series: 'spring', title: 'Spring wk 1' };
const names = steps => steps.map(s => s.task);

const plain = stepSource({ tpls, wf, assign: {} });
t('a track session: its track’s steps, its whole-program step, then ALL', names(plain.for(kali[0])), ['Upload readings', 'Check the Zoom link', 'Season budget', 'Send bio and headshot']);
t('the whole-program step is known', plain.whole({ track: 'SS', task: 'Season budget' }), true);
t('a session step is not', plain.whole({ track: 'SS', task: 'Upload readings' }), false);

const moved = stepSource({ tpls, wf, assign: { 'series:kali': 'K-SS' } });
t('moved to a kind with steps: that kind’s (on, made from sessions or the whole program), then ALL', names(moved.for(kali[0])), ['Plan the season', 'Send the week’s practice', 'Send bio and headshot']);
t('its kind', moved.kindFor(kali[0]), 'K-SS');
t('another program in the track keeps the track’s', names(moved.for(other)), ['Upload readings', 'Check the Zoom link', 'Season budget', 'Send bio and headshot']);
const empty = stepSource({ tpls, wf, assign: { 'series:kali': 'K-NEW' } });
t('moved to a kind with no steps yet: keeps its track’s', names(empty.for(kali[0])), ['Upload readings', 'Check the Zoom link', 'Season budget', 'Send bio and headshot']);

t('first session and name per program', programFirsts([...kali, other]), { kali: { id: 'k1', date: '2027-02-03', name: 'Kālī' }, spring: { id: 'o1', date: '2027-03-03', name: 'Spring' } });
t('built in Program Design: a plan or a program name', [designed({ plan_window: '3' }), designed({ program_name: 'Kālī' }), designed({ launch_date: '2027-01-20' }), designed({})], [true, true, true, false]);

// The sync's tidy-up: a track step's task is left open while the program keeps its track; closed once it follows a kind without that step
const task = { id: 'x', name: 'Upload readings — Kālī wk 1 (2027-02-03)', completed: false, createdBy: '', description: '[ep:k1:upload-readings:mary]' };
t('kept while it follows its track', orphans([task], kali, tpls, plain).length, 0);
t('closed once its kind’s workflow has no such step', orphans([task], kali, tpls, moved).length, 1);
t('automatic steps', [isAutomatic({ assign_to: 'Automatic' }), isAutomatic({ assign_to: 'automatic (Make)' }), isAutomatic({ assign_to: 'Floss' })], [true, true, false]);
t('an automatic step runs by itself', doneLabel({ task: 'Recording processed and posted to Circle', assign_to: 'Automatic' }), 'Runs by itself');
t('the replay automation is suggested, automatic', SUGGESTED.find(x => /posted to Circle/.test(x.task))?.assign_to, 'Automatic');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
