// Kinds, programs and sessions for Tasks & Workflows (lib/ops/taskgroups.js), no network:
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/task-groups.mjs
import { programName, programsOf, taskKind, kindList, newKindCode, progTag, programKey } from '../../lib/ops/taskgroups.js';
let bad = 0;
const t = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const ev = (id, date, track, title, extra = {}) => ({ id, date, track, title, ...extra });

t('shared words, "wk N" dropped', programName([ev('a', '2027-01-27', 'SS', 'The Many Faces of Kālī wk 1'), ev('b', '2027-02-03', 'SS', 'The Many Faces of Kālī wk 2')]), 'The Many Faces of Kālī');
t('shared words before a colon', programName([ev('a', '1', 'SS', 'The Many Faces of Kālī: Who is Kālī?'), ev('b', '2', 'SS', 'The Many Faces of Kālī: Bengal & Devotion')]), 'The Many Faces of Kālī');
t('"Open Session 1", "Open Session 2"', programName([ev('a', '1', 'SS', 'Open Session 1'), ev('b', '2', 'SS', 'Open Session 2')]), 'Open Session');
t('program name wins', programName([ev('a', '1', 'WS', 'x', { program_name: 'Christian Mysticism' }), ev('b', '2', 'WS', 'y')]), 'Christian Mysticism');
t('nothing shared: first title before the colon', programName([ev('a', '1', 'MM', 'Two Tongues: a talk'), ev('b', '2', 'MM', 'Shadow Speech')]), 'Two Tongues');

const cal = [
  ev('2027-01-27-ss', '2027-01-27', 'SS', 'Kālī wk 1', { series: 'kali' }), ev('2027-02-03-ss', '2027-02-03', 'SS', 'Kālī wk 2', { series: 'kali' }),
  ev('2027-01-04-mm', '2027-01-04', 'MM', 'Meditation Mondays'),
];
const assign = { 'series:kali': 'K-SS' };
const progs = programsOf(cal, assign);
t('a series is one program, moved to its new kind', progs.map(p => [p.key, p.kind, p.sessions.length, p.first, p.last]), [['event:2027-01-04-mm', 'MM', 1, '2027-01-04', '2027-01-04'], ['series:kali', 'K-SS', 2, '2027-01-27', '2027-02-03']]);
t('program key', programKey(cal[0]), 'series:kali');
const byId = Object.fromEntries(cal.map(e => [e.id, e])), bySeries = { kali: cal[0] };
t('a whole-program task sits in its program’s kind', taskKind({ description: `x\n${progTag('kali')}` }, { byId, bySeries, assign }), 'K-SS');
t('a session task too', taskKind({ description: '[ep:2027-02-03-ss:readings:mary]' }, { byId, bySeries, assign }), 'K-SS');
t('an unmoved session keeps its track', taskKind({ description: '[ep:2027-01-04-mm:book:floss]' }, { byId, bySeries, assign }), 'MM');
t('no session: none', taskKind({ description: 'plain' }, { byId, bySeries, assign }), 'none');
t('kinds: tracks then added ones', kindList(cal, { 'K-SS': 'Seasonal Sādhana', MM: 'Monday Meditations' }).map(k => [k.key, k.name, k.added]),
  [['SS', 'Sādhana School session', false], ['MM', 'Monday Meditations', false], ['K-SS', 'Seasonal Sādhana', true]]);
t('new code from the name', newKindCode('Seasonal Sādhana', []), 'K-SS');
t('new code made unique', newKindCode('Seasonal Sādhana', ['K-SS']), 'K-SS2');
t('one-word name', newKindCode('Retreats', []), 'K-RX');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
