// Which of a teacher's offerings are one request (lib/teach groupOfferings, Dec 19 2026: "Two Tongues is a single Workshop with two sessions").
// No network: `node --import ./scripts/ce-test/register.mjs scripts/ops-test/offer-groups.mjs`
import { groupOfferings } from '../../lib/teach.js';
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) fails++; };
const offs = [
  { key: 'os', talk: 'Two Tongues', title: 'Open Session: Two Tongues', whole: 'Open Session', start: '2027-02-06' },
  { key: 'pr', talk: 'Two Tongues: Teaching the Subtle in Secular Rooms', whole: 'Practicum', start: '2027-02-07' },
  { key: 'mm', title: 'Meditation Mondays', start: '2026-12-28' },
  { key: 'mr', talk: 'Meditation: Only the object shines', whole: 'Meditation Resolution 2027', start: '2027-01-03' },
  { key: 'os2', talk: 'Two Tongues', whole: 'Open Session', start: '2027-04-10' },
];
const g = groupOfferings(offs);
t('the Saturday and Sunday Two Tongues are one request', g.os === g.pr, g);
t('a Two Tongues two months later is its own', g.os2 !== g.os, g);
t('different titles stay apart', g.mm !== g.mr && g.mm !== g.os, g);
const apart = groupOfferings(offs, { pr: { apart: true } });
t('kept apart when staff say so', apart.os !== apart.pr, apart);
const joined = groupOfferings(offs, { mm: { join: 'mm' }, mr: { join: 'mm' } });
t('joined when staff put them together', joined.mm === joined.mr && joined.os === joined.pr, joined);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
