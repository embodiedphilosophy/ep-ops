// Programs and their parts, the pure part (lib/ops/parts.js): what may be made a part of what, and how parts nest and add up on the
// front page. node --import ./scripts/ce-test/register.mjs scripts/ops-test/parts.mjs
import { partProblem, nest, rollup, containerSlug } from '../../lib/ops/parts.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const offs = [{ series: 'meditation-pass', title: 'Meditation Pass', container: true }, { series: 'mm-march', title: 'Meditation Mondays · March', part_of: 'meditation-pass' },
  { series: 'kali', title: 'The Many Faces of Kālī' }, { series: 'winter-launch', title: 'Winter Launch', part_of: 'kali' }, { series: 'heart', title: 'The Heart of Recognition' }];
t('a program can be made a part of a container', partProblem({ child: 'heart', parent: 'meditation-pass', offerings: offs }) === '');
t('clearing the link is always fine', partProblem({ child: 'heart', parent: '', offerings: offs }) === '');
t('not of itself', /itself/.test(partProblem({ child: 'heart', parent: 'heart', offerings: offs })));
t('not of something that is a part', /itself a part/.test(partProblem({ child: 'heart', parent: 'mm-march', offerings: offs })));
t('a program that holds parts cannot become a part', /already holds parts/.test(partProblem({ child: 'kali', parent: 'meditation-pass', offerings: offs })));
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
process.exitCode = bad ? 1 : 0;
