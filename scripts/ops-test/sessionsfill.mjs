// Sessions to fill: the grouping and counts, as pure functions. node scripts/ops-test/sessionsfill.mjs
import { sessionsToFill } from '../../lib/ops/sessionsfill.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const today = '2026-12-10', ev = (id, date, o = {}) => ({ sched_id: id, date, status: 'Confirmed', series: 'S1', track: 'EVENT', program_name: 'Symposium', title: 'Symposium — ' + id, teachers: '', teacher_host_emails: '', ...o });
const cal = [ev('E1', '2027-01-02'), ev('E2', '2027-01-03', { teachers: 'Mary', teacher_host_emails: 'mary@x.org' }), ev('E3', '2027-03-20'), ev('E4', '2027-06-01'), ev('E5', '2026-01-01'),
  ev('E6', '2027-01-04', { status: 'Cancelled' }), ev('E7', '2027-01-05', { series: '', track: 'MM', program_name: '', title: 'Meditation Mondays: Jan' }), ev('E8', '2027-01-06', { series: '', track: 'EVENT', program_name: '', title: 'Open Session 2' }), ev('E9', '2027-01-07', { series: '', track: 'EVENT', program_name: '', title: 'Open Session 3' })];
const r = sessionsToFill(cal, { today, signed: new Set(['mary@x.org']), profiles: [{ email: 'mary@x.org', bio: 'b', photo_url: 'p' }], invites: [{ status: 'sent', offering: 'event:E7', name: 'Onika Mays' }] });
t('only the next 90 days, not cancelled, not past', r.groups.flatMap(g => g.rows).map(x => x.id).join() === 'E1,E2,E7,E8,E9' || r.groups.flatMap(g => g.rows).map(x => x.id).sort().join() === 'E1,E2,E7,E8,E9', r.groups.map(g => g.rows.map(x => x.id)));
t('grouped by program, soonest first', r.groups.map(g => g.name).join() === 'Symposium,Meditation Mondays,Open Session' && r.groups[2].rows.length === 2);
t('tiles count each state', r.tiles.confirmed === 1 && r.tiles.waiting === 1 && r.tiles.open === 3, r.tiles);
t('an open session within 30 days is flagged', r.groups[0].rows[0].soon === true && r.tiles.soon === 3);
t('a waiting session names who was asked', /Onika Mays/.test(r.groups[1].rows[0].note));
t('"filled" counts confirmed only', r.groups[0].filled === 1 && r.groups[0].total === 2);
// A LAUNCH row (ENROLLMENT OPENS) marks a launch moment, not a session: it never needs a teacher (Jake, 17 Dec 2026)
const l = sessionsToFill([ev('E10', '2027-01-06', { series: '', track: 'LAUNCH', program_name: '', title: 'ENROLLMENT OPENS — Winter 2027' })], { today });
t('an ENROLLMENT OPENS launch row is not a session to fill', l.groups.length === 0 && l.tiles.open === 0, l);
// Meditation Resolution 2027 (Dec 18 2026): the program's own single entry beside its series' sessions is not a session, and the year stays in the name
const mr = (id, date, time, title, o = {}) => ({ sched_id: id, date, time, status: 'Confirmed', series: 'MR27', track: 'EVENT', program_name: 'Meditation Resolution 2027', title: `Meditation Resolution 2027: ${title}`, teachers: '', ...o });
const m = sessionsToFill([{ sched_id: 'E051', date: '2027-01-01', status: 'Confirmed', series: 'MR27', track: 'EVENT', program_name: '', title: 'Meditation Resolution 2027', teachers: '' },
  mr('E207', '2027-01-01', '2pm ET', 'Lecture: Patañjali’s map of the mind'), mr('E202', '2027-01-01', '9am ET', 'Meditation: Binding attention to a place'), mr('E203', '2027-01-02', '9am ET', 'Meditation: The unbroken stream'),
  ev('E1', '2027-01-01', { series: '', program_name: '', title: 'Open Session 2', time: '11am ET' })], { today });
t('one Meditation Resolution 2027, its own entry not counted as a session', m.groups.filter(g => /Meditation Resolution/.test(g.name)).map(g => `${g.name}:${g.total}`).join() === 'Meditation Resolution 2027:3', m.groups.map(g => [g.name, g.total]));
t('the date list mixes programs, each day in time order', m.rows.map(x => x.id).join() === 'E202,E1,E207,E203' && m.rows[1].program === 'Open Session', m.rows.map(x => [x.id, x.time, x.program]));
t('a session of a program offers that session on its own', m.rows.find(x => x.id === 'E207').offering === 'event:E207');
// An invitation to one session of a program counts for that session only (Dec 18 2026)
const one = sessionsToFill([mr('E202', '2027-01-01', '9am ET', 'Meditation: Binding attention to a place'), mr('E207', '2027-01-01', '2pm ET', 'Lecture: Patañjali’s map of the mind')], { today, invites: [{ status: 'asked', offering: 'event:E207', name: 'Five Tattvas' }] });
t('an invitation to one session: that session waits, the other is still open', one.rows.find(x => x.id === 'E207').state === 'invited_waiting' && one.rows.find(x => x.id === 'E202').state === 'needs_teacher', one.rows.map(x => [x.id, x.state]));
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
