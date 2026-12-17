// Program Design › Teachers: who is already known for each event (lib/ops/teacherknown.js). No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/teacherknown-rules.mjs
import { knownTeachers, settled } from '../../lib/ops/teacherknown.js';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const events = [{ sid: 'E053', teachers: 'Ana Ruiz' }, { sid: 'E062', teachers: '' }, { sid: 'E075', teachers: 'TBD' }, { sid: 'E089', teachers: '[Guest]' }];
const board = [{ session: 'E062', placed: { name: 'Ben Ode', topic: 'The Attention Economy' }, offered: [{ name: 'Ben Ode' }, { name: 'Cy Park', topic: 'x' }, { name: 'Dee Lo', placedElsewhere: '2027-05-04' }] },
  { session: 'E075', placed: null, offered: [{ name: 'Eve Sun', topic: 'Dhāraṇā' }] }];
const invites = [{ offering: 'event:E062', name: 'Ben Ode', status: 'sent', created_at: '2026-12-01' }];
const k = knownTeachers({ events, board, invites });
ok(k.E053.on.join() === 'Ana Ruiz' && settled(k.E053), 'a teacher on the event is settled');
ok(k.E062.placed?.name === 'Ben Ode' && k.E062.placed.status === 'invited' && !settled(k.E062), 'placed and invited is shown but not settled');
ok(k.E062.offered.map(o => o.name).join() === 'Cy Park', 'others who offered the date, not the one placed, not one placed elsewhere');
ok(!k.E075.on.length && k.E075.offered[0].name === 'Eve Sun', 'TBD is nobody; who offered the date is shown');
ok(!k.E089, 'a placeholder name and nothing else: nothing known');
ok(settled(knownTeachers({ events: [{ sid: 'E1', teachers: '' }], board: [{ session: 'E1', placed: { name: 'Fay' }, offered: [] }], invites: [{ offering: 'event:E1', name: 'Fay', status: 'accepted', created_at: '1' }] }).E1), 'placed and said yes is settled');
