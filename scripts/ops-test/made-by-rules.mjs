// Program Design › Mood board and Copy, made in house or by the teacher: which onboarding steps the teacher keeps (lib/ops/onboarding.js). No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/made-by-rules.mjs
import { stepsOf, inHouse } from '../../lib/ops/onboarding.js';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const keys = made => stepsOf({ launch: '2027-03-01', today: '2026-12-17', made }).map(s => s.key);
const all = keys({});
ok(all.includes('mood') && all.includes('blurbs') && all.includes('title'), 'by default the teacher is asked for the mood board and the blurbs', all.join());
ok(!keys({ mood: 'house' }).includes('mood') && keys({ mood: 'house' }).includes('blurbs'), 'mood board in house: no mood board step');
ok(!keys({ copy: 'house' }).includes('blurbs') && keys({ copy: 'house' }).includes('title'), 'copy in house: no blurbs, the title and summary stay with the teacher');
const both = stepsOf({ launch: '2027-03-01', today: '2026-12-17', made: { mood: 'house', copy: 'house' } });
ok(both.length === all.length - 2 && both.map(s => s.n).join() === both.map((_, i) => i + 1).join(), 'both in house: two fewer steps, numbered without gaps');
ok(inHouse({ mood: 'teacher', copy: 'house' }).has('blurbs') && !inHouse({}).size, 'nothing is skipped unless chosen');
