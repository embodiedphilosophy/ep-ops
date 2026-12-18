// No network: where each program sits on Program Design's front page (lib/ops/homes.js). The weekly Meditation Mondays go into the Meditation Pass,
// the Saturday Open Session and Sunday Practicum into Sahṛdaya Upāya (never a one-to-one), Sādhana School seasons into the year that covers them,
// and nothing called Sādhana School is left standing beside its year. node --import ./scripts/ce-test/register.mjs scripts/ops-test/program-homes.mjs
import { homesOf, homeFor, foldIntoHomes } from '../../lib/ops/homes.js';

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };

const box = (key, title) => ({ key, title, container: true, parts: [], moments: [], stages: ['', '', '', '', '', '', '', ''], next: '', date: '', launch: '' });
const row = (key, title, extra = {}) => ({ key, title, stages: ['d', '', '', '', '', '', '', ''], next: 'Teacher assigned', date: '2027-02-01', launch: '', ...extra });
const containers = [box('meditation-pass', 'Meditation Pass'), box('sahrdaya-upaya', 'Sahṛdaya Upāya'), box('ss-2026', 'Sādhana School 2026-2027: The Path of Recognition'),
  box('ws-2027', 'Wisdom School 2027: The Attention Project'), box('ws-2026', 'Wisdom School 2026: The Pilgrimage Project')];
const homes = homesOf(containers);
ok(homes.length === 5, 'five programs can hold others');
ok(homes.find(h => h.key === 'ss-2026').from === '2026-09-01' && homes.find(h => h.key === 'ss-2026').to === '2027-08-31', 'a Sādhana School year runs September to August');

ok(homeFor({ track: 'MM', title: 'Meditation Mondays · Mon 4 Jan', date: '2027-01-04' }, homes) === 'meditation-pass', 'a Monday meditation is the Meditation Pass’s');
ok(homeFor({ track: 'SSWW', group: 'sadhana', title: 'Open Session', series: 'open-session', date: '2027-02-06' }, homes) === 'sahrdaya-upaya', 'the Open Session is a Sahṛdaya Upāya weekend immersion');
ok(homeFor({ group: 'sadhana', title: 'Practicum', series: 'practicum', date: '2027-02-07' }, homes) === 'sahrdaya-upaya', 'the Practicum is Sahṛdaya Upāya’s');
ok(homeFor({ group: 'sahridaya', title: 'Mentorship one-to-one with Jacob', date: '2027-01-28' }, homes) === '', 'a one-to-one is never put in Sahṛdaya Upāya');
ok(homeFor({ group: 'sadhana', title: 'The Many Faces of Kālī', series: 'kali', date: '2027-01-27' }, homes) === 'ss-2026', 'Winter is in Sādhana School 2026-2027');
ok(homeFor({ group: 'sadhana', title: 'Poetry as Philosophy', series: 'poetry', date: '2027-04-21' }, homes) === 'ss-2026', 'Spring is in Sādhana School 2026-2027');
ok(homeFor({ group: 'sadhana', title: 'Fall 2027', series: 'fall-27', date: '2027-10-20' }, homes) === '', 'a season of a year not set up yet stays on its own');
ok(homeFor({ group: 'wisdom', title: 'A pathway', date: '2027-03-01' }, homes) === 'ws-2027', 'Wisdom School by its year');
ok(homeFor({ group: 'special', title: 'Vasanta Navaratri', date: '2027-03-22' }, homes) === '', 'Special Events stay where they are');

const rows = [...containers, row('E101', 'Meditation Mondays · Mon 4 Jan', { track: 'MM', date: '2027-01-04', sid: 'E101' }), row('E102', 'Meditation Mondays · Mon 11 Jan', { track: 'MM', date: '2027-01-11', sid: 'E102' }),
  row('P-kali', 'The Many Faces of Kālī', { group: 'sadhana', series: 'kali', date: '2027-01-27' }), row('P-open', 'Open Session', { group: 'sadhana', track: 'SSWW', series: 'open', date: '2027-02-06' }),
  row('P-prac', 'Practicum', { group: 'sahridaya', series: 'prac', date: '2027-02-07' }), row('P-nav', 'Vasanta Navaratri', { group: 'special', date: '2027-03-22' }),
  { ...row('pencil', 'Held', { group: 'sadhana' }), tentative: true }];
const out = foldIntoHomes(rows), by = k => out.find(r => r.key === k);
ok(out.length === 7, `the top level keeps only the five programs, Special Events and the pencilled one (got ${out.length})`);
ok(by('meditation-pass').parts.map(p => p.key).join() === 'E101,E102', 'the Meditation Pass holds every Monday, in date order');
ok(by('sahrdaya-upaya').parts.map(p => p.key).join() === 'P-open,P-prac', 'Sahṛdaya Upāya holds the Open Session and the Practicum');
ok(by('ss-2026').parts.map(p => p.key).join() === 'P-kali', 'Sādhana School 2026-2027 holds its season');
ok(by('meditation-pass').stages[0] === 'd' && by('meditation-pass').next === 'Teacher assigned' && by('meditation-pass').date === '2027-01-04', 'a program’s progress, next thing and first date come from what it holds');
ok(!!by('pencil'), 'a pencilled program is never moved');
ok(foldIntoHomes([row('x', 'Alone')]).length === 1, 'nothing changes when no program holds others');

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
