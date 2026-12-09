// lib/ops/umbrella.js: sessions under a row for the whole program (Meditation Resolution's shape) are found, the row itself and
// programs without such a row are not. Pure: node scripts/ops-test/umbrella.mjs
import { underWhole } from '../../lib/ops/umbrella.js';
let bad = 0; const ck = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } else console.log('ok  ', n); };
const cal = [
  { id: 'a', series: 'medres', date: '2027-01-01', end_date: '2027-01-05' },
  { id: 'b', series: 'medres', date: '2027-01-01', end_date: '' },
  { id: 'c', series: 'medres', date: '2027-01-02', end_date: '2027-01-02' },
  { id: 'd', series: 'kali', date: '2027-01-27', end_date: '' },
  { id: 'e', series: 'kali', date: '2027-02-03', end_date: '' },
  { id: 'f', series: 'navaratri', date: '2026-10-11', end_date: '2026-10-20' },
  { id: 'g', series: '', date: '2027-01-01', end_date: '' },
];
const s = underWhole(cal);
ck('the sessions under the whole-program row are found', s.has('b') && s.has('c'));
ck('the row itself is not', !s.has('a'));
ck('a program without such a row is left alone', !s.has('d') && !s.has('e'));
ck('a multi-day event on its own is left alone', !s.has('f'));
ck('an event with no series is left alone', !s.has('g'));
console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
