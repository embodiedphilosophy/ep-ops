// lib/ops/remindersched.js (18 Dec 2026): when each confirmed teacher's three reminders go out, and the recent ones that went or didn't.
// Run: node --import ./scripts/ce-test/register.mjs scripts/ops-test/remindersched.mjs
import { buildReminders, addDays } from '../../lib/ops/remindersched.js';
let bad = 0; const ok = (c, m, x = '') => { if (!c) { bad++; console.error('FAIL', m, x); } else console.log('ok -', m); };
const today = '2026-12-18';
const team = [{ name: 'Nataraj Chaitanya', email: 'nataraj@example.org' }, { name: 'Mary Reilly Nichols', email: 'mary@example.org' }];
const rows = [
  { id: 'E100', date: '2026-12-21', time: '12pm', title: 'Meditation Mondays', teachers: 'Nataraj Chaitanya', teacher_host_emails: 'nataraj@example.org' },
  { id: 'E101', date: '2027-01-12', time: '9am', title: 'The Scattered Mind', teachers: 'Mary Reilly Nichols', teacher_host_emails: 'mary@example.org' },
  { id: 'E102', date: '2026-12-30', time: '', title: 'A session with nobody', teachers: '', teacher_host_emails: '' },
  { id: 'E103', date: '2027-01-04', time: '12pm', title: 'Cancelled one', teachers: 'Nataraj Chaitanya', teacher_host_emails: 'nataraj@example.org', status: 'Cancelled' },
  { id: 'E099', date: '2026-12-16', time: '', title: 'Last Wednesday', teachers: 'Mary Reilly Nichols', teacher_host_emails: 'mary@example.org' },
  { id: 'E098', date: '2026-12-17', time: '12pm', title: 'Yesterday’s talk', teachers: 'Nataraj Chaitanya', teacher_host_emails: 'nataraj@example.org' },
  { id: 'E200', date: '2027-03-30', time: '', title: 'Too far ahead', teachers: 'Mary Reilly Nichols', teacher_host_emails: 'mary@example.org' },
];
const log = [
  { event_id: 'E100', session_date: '2026-12-21', stage: 'week', email: 'nataraj@example.org', ok: true, error: '', sent_at: '2026-12-14T13:00:05.000Z' },
  { event_id: 'E099', session_date: '2026-12-16', stage: 'day', email: 'mary@example.org', ok: false, error: 'Mailbox full', sent_at: '2026-12-15T13:00:04.000Z' },
  { event_id: 'E099', session_date: '2026-12-16', stage: 'today', email: 'mary@example.org', ok: true, error: '', sent_at: '2026-12-16T13:00:03.000Z' },
];
const d = buildReminders({ rows, team, log, today });
const nat = d.scheduled.find(t => t.name === 'Nataraj Chaitanya'), mary = d.scheduled.find(t => t.name === 'Mary Reilly Nichols');
ok(d.scheduled.length === 2, 'two confirmed teachers have reminders scheduled', JSON.stringify(d.scheduled.map(t => t.name)));
ok(nat?.sessions.length === 1, 'a cancelled session gets no reminders', JSON.stringify(nat?.sessions.map(s => s.id)));
const mm = nat.sessions[0].stages;
ok(mm[0].state === 'sent' && mm[1].state === 'scheduled' && mm[1].due === '2026-12-20' && mm[2].due === '2026-12-21', 'Meditation Mondays: week-before sent; day-before 20 Dec and day-of 21 Dec scheduled', JSON.stringify(mm));
ok(mary.sessions.length === 1 && mary.sessions[0].stages.map(s => s.due).join() === '2027-01-05,2027-01-11,2027-01-12', 'The Scattered Mind: 5 Jan, 11 Jan, 12 Jan', JSON.stringify(mary.sessions));
ok(!mary.sessions.some(s => s.id === 'E200'), 'sessions beyond six weeks aren’t listed yet');
ok(d.noEmail.length === 1 && d.noEmail[0].id === 'E102', 'a session with no teacher email is flagged');
// Recent
ok(d.recent[0].when > d.recent[d.recent.length - 1].when, 'recent: newest first');
const failed = d.recent.find(r => r.state === 'failed');
ok(failed && failed.note === 'Mailbox full' && failed.name === 'Mary Reilly Nichols' && failed.title === 'Last Wednesday', 'recent: a failed send names the teacher, the session and the reason', JSON.stringify(failed));
const missed = d.recent.find(r => r.state === 'missed');
ok(missed && missed.title === 'Yesterday’s talk' && d.recent.filter(r => r.state === 'missed').length === 2, 'recent: reminders due since records began and never sent show as missed (day before and day of)', JSON.stringify(d.recent.filter(r => r.state === 'missed')));
ok(!d.recent.some(r => r.state === 'missed' && r.title === 'Last Wednesday'), 'a reminder due before records began (14 Dec) isn’t called missed');
ok(d.sent === 2 && d.failed === 3, 'counts: 2 sent, 3 didn’t (one failed, two missed)', JSON.stringify({ sent: d.sent, failed: d.failed }));
// No log: still shows the schedule, nothing as missed
const n = buildReminders({ rows, team, log: null, today });
ok(n.scheduled.length === 2 && n.recent.length === 0 && !n.logged, 'without the record: the schedule still shows, nothing claimed as sent or missed');
ok(addDays('2026-12-31', 1) === '2027-01-01', 'dates roll over the year');
console.log(bad ? `${bad} failed` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
