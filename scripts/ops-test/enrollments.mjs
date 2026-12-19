// Programming › Enrollments, the counting rules (lib/ops/enrollments.js), no network: node --import ./scripts/ce-test/register.mjs scripts/ops-test/enrollments.mjs
const ok = (c, m = '') => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } };
import { peopleIn, summarize, startFrom } from '../../lib/ops/enrollments.js';
const now = Date.parse('2026-12-19T16:00:00Z'), d = n => new Date(now - n * 86400000).toISOString();
const lists = { 1: [{ id: 1, first_name: 'A', tagged_at: d(0.1) }, { id: 2, first_name: 'B', tagged_at: d(10) }], 2: [{ id: 2, tagged_at: d(3) }, { id: 3, tagged_at: d(40) }] };
const all = peopleIn(lists, [1, 2]); ok(all.size === 3, 'union once each');
ok(all.get('2').at === Date.parse(d(10)), 'earliest tag wins');
ok(peopleIn(lists, [1], [2]).size === 1, 'minus');
const s = summarize(all, now); ok(s.count === 3 && s.today === 1 && s.week === 1 && s.month === 2 && s.spark.length === 30 && s.spark.reduce((a, b) => a + b) === 2, JSON.stringify(s));
ok(startFrom([{ date: '2026-12-01', title: 'Kālī' }, { date: '2027-01-20', title: 'The Many Faces of Kālī wk 1' }, { date: '2027-01-27', title: 'Kali wk 2' }], /k[aā]l[iī]/i, '2026-12-19') === '2027-01-20');
console.log('pure ok');
