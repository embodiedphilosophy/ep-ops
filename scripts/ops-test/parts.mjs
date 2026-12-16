// Programs and their parts, the pure part (lib/ops/parts.js): what may be made a part of what, and how parts nest and add up on the
// front page. node --import ./scripts/ce-test/register.mjs scripts/ops-test/parts.mjs
import { partProblem, nest, rollup, containerSlug, below, partKey } from '../../lib/ops/parts.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const offs = [{ series: 'meditation-pass', title: 'Meditation Pass', container: true }, { series: 'mm-march', title: 'Meditation Mondays · March', part_of: 'meditation-pass' },
  { series: 'kali', title: 'The Many Faces of Kālī' }, { series: 'winter-launch', title: 'Winter Launch', part_of: 'kali' }, { series: 'heart', title: 'The Heart of Recognition' }];
t('a program can be made a part of a container', partProblem({ child: 'heart', parent: 'meditation-pass', offerings: offs }) === '');
t('clearing the link is always fine', partProblem({ child: 'heart', parent: '', offerings: offs }) === '');
t('not of itself', /itself/.test(partProblem({ child: 'heart', parent: 'heart', offerings: offs })));
t('a part can hold parts (up to three levels)', partProblem({ child: 'heart', parent: 'mm-march', offerings: offs }) === '');
t('a program that holds parts can become a part', partProblem({ child: 'kali', parent: 'meditation-pass', offerings: offs }) === '');
const deep = [...offs, { series: 'sub', title: 'Sub', part_of: 'mm-march' }];
t('not more than three deep', /three deep/.test(partProblem({ child: 'heart', parent: 'sub', offerings: deep })));
t('a program holding two levels cannot go under a part', /three deep/.test(partProblem({ child: 'meditation-pass', parent: 'kali', offerings: deep })));
t('not of its own part (no loops)', /already a part of this one/.test(partProblem({ child: 'meditation-pass', parent: 'mm-march', offerings: offs })));
t('everything below a program', [...below('meditation-pass', deep)].sort().join() === 'mm-march,sub');
t('not of something that does not exist', /isn’t set up/.test(partProblem({ child: 'heart', parent: 'nope', offerings: offs })));
t('the slug of a name', containerSlug('Meditation Pass') === 'meditation-pass', containerSlug('Meditation Pass'));
t('rollup: done only when every part is done, under way when any has begun', rollup([['d', 'h', ''], ['d', '', '']]).join() === 'd,h,,,,,,');
const row = (series, title, stages, partOf = '', extra = {}) => ({ key: series, series, title, stages, partOf, next: '', launch: '', date: '', ...extra });
const rows = [row('mm-march', 'Meditation Mondays · March', ['d', 'd', '', '', '', '', '', ''], 'meditation-pass', { date: '2027-03-01' }), row('kali', 'The Many Faces of Kālī', ['d', '', '', '', '', '', '', '']),
  row('winter-launch', 'Winter Launch', ['', 'h', '', '', '', '', '', ''], 'kali'), row('heart', 'The Heart of Recognition', ['', '', '', '', '', '', '', ''])];
const top = nest({ rows, offerings: offs });
t('parts leave the top level and sit under their program', !top.some(r => ['mm-march', 'winter-launch'].includes(r.series)));
t('a program with sessions of its own carries its parts', top.find(r => r.series === 'kali').parts.map(p => p.series).join() === 'winter-launch');
const mp = top.find(r => r.series === 'meditation-pass');
t('a container with no sessions gets a row, with its parts and a rolled-up bar', mp?.container && mp.parts.length === 1 && mp.stages[0] === 'd' && mp.sub === '1 part' && mp.date === '2027-03-01', mp);
t('a program nobody has joined stays where it was', top.some(r => r.series === 'heart' && !r.parts));
const empty = nest({ rows: [], offerings: [{ series: 'wisdom-school', title: 'Wisdom School', container: true }] });
t('an empty container still shows, so parts can be added', empty.length === 1 && empty[0].sub === '0 parts');
t('a part whose program is gone goes back to the top level', nest({ rows: [row('x', 'X', [], 'gone')], offerings: [] }).length === 1);
const o3 = [{ series: 'sadhana', title: 'Sādhana School', container: true }, { series: 'sahridaya', title: 'Sahṛdaya Upāya', container: true, part_of: 'sadhana' },
  { series: 'fall', title: 'The Heart of Recognition', part_of: 'sadhana' }, { series: 'ws-mar', title: 'March Weekend Workshop', part_of: 'sahridaya' }];
const t3 = nest({ rows: [row('fall', 'The Heart of Recognition', ['d', '', '', '', '', '', '', '']), row('ws-mar', 'March Weekend Workshop', ['', 'h', '', '', '', '', '', ''], 'sahridaya', { date: '2027-03-06' })], offerings: o3 });
t('a part of a part sits two levels down', t3.length === 1 && t3[0].series === 'sadhana' && t3[0].parts.map(p => p.series).sort().join() === 'fall,sahridaya' && t3[0].parts.find(p => p.series === 'sahridaya').parts[0].series === 'ws-mar', JSON.stringify(t3.map(x => x.series)));
t('the top program rolls up through the middle one', t3[0].date === '2027-03-06' && t3[0].stages[1] === 'h');
// A weekly track's month (Meditation Mondays) has no Series: its month key is its part key, so it can be filed under the Meditation Pass
t('a weekly month is keyed by its month', partKey({ key: 'MM-2027-01', program: '' }) === 'mm-2027-01', partKey({ key: 'MM-2027-01' }));
t('a program is keyed by its Series', partKey({ key: 'P-kali', program: 'kali' }) === 'kali');
t('a single event has no part key', partKey({ key: 'E051', program: '' }) === '');
const mm = nest({ rows: [row('mm-2027-01', 'Meditation Mondays: January', ['d', '', '', '', '', '', '', ''], 'meditation-pass', { date: '2027-01-04' })],
  offerings: [...offs, { series: 'mm-2027-01', title: 'Meditation Mondays: January 2027', part_of: 'meditation-pass' }] });
t('a filed month sits inside the Meditation Pass', mm.length >= 1 && mm.find(r => r.series === 'meditation-pass')?.parts.some(p => p.series === 'mm-2027-01'), mm);
process.exitCode = bad ? 1 : 0;
