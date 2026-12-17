// Program Design › Teachers, the pure rules (lib/ops/addressbook.js): the address book from past events, the website's teachers and invitations;
// the slots (rows and modules); the checks on saving the 1st, 2nd and 3rd choices. No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/addressbook-rules.mjs
import { addressBook, slotsOf, picksChanges } from '../../lib/ops/addressbook.js';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const cal = [
  { date: '2025-03-04', teachers: 'Ana Ruiz', teacher_host_emails: 'ana@example.org', status: 'Done' },
  { date: '2025-09-02', teachers: 'Ana Ruiz', teacher_host_emails: 'Ana@Example.org', status: 'Done' },
  { date: '2025-10-07', teachers: 'Ben Ode & Cy Park', teacher_host_emails: 'ben@example.org, cy@example.org', status: 'Done' },
  { date: '2025-11-04', teachers: 'Dee Lo', teacher_host_emails: '', status: 'Cancelled' },
  { date: '2027-05-04', teachers: 'Future Person', teacher_host_emails: 'f@example.org', status: 'Not started' },
  { date: '2025-12-02', teachers: 'TBD', teacher_host_emails: '', status: 'Done' },
];
const book = addressBook({ cal, site: [{ name: 'Ana Ruiz', photo_url: 'x.jpg' }, { name: 'Eve Sun' }], invites: [{ name: 'Gil Tam', email: 'gil@example.org', created_at: '2026-11-02T10:00:00Z', status: 'sent' }], today: '2026-12-17' });
const by = n => book.find(p => p.name === n);
ok(by('Ana Ruiz')?.count === 2 && by('Ana Ruiz').last === '2025-09-02' && by('Ana Ruiz').email === 'ana@example.org' && by('Ana Ruiz').photo === 'x.jpg', 'one entry per person, with last taught, sessions, email and photo', JSON.stringify(by('Ana Ruiz')));
ok(by('Ben Ode')?.email === 'ben@example.org' && by('Cy Park')?.email === 'cy@example.org', 'two teachers on one event are paired with their emails');
ok(!by('Dee Lo') && !by('Future Person') && !by('TBD'), 'no cancelled, future-only or placeholder names');
ok(by('Eve Sun') && by('Gil Tam')?.invited === '2026-11-02', 'the website’s teachers and the people invited are in the book');
ok(book.map(p => p.name).join() === [...book.map(p => p.name)].sort().join(), 'sorted by name');
const rows = [{ id: 'a', type: 'lecture', modules: [] }, { id: 'b', type: 'course', modules: [{ id: 'm1' }, { id: 'm2' }] }];
ok(slotsOf(rows).map(s => s.slot).join() === 'a,b,b/m1,b/m2', 'a slot for each row and each module');
const k = picksChanges({ a: [{ name: 'Ana Ruiz', email: 'ana@example.org' }, { name: 'New One', email: 'new@example.org', why: 'Great', new: true }, {}, { name: 'Fourth' }], gone: [{ name: 'X' }], 'b/m2': [{}, { name: 'Ben Ode' }] }, rows);
ok(!k.error && k.picks.a.length === 2 && k.picks.a[1].new && !k.picks.gone, 'up to three choices; empty ones and removed rows dropped', JSON.stringify(k));
ok(k.picks['b/m2'].length === 2 && k.picks['b/m2'][0].name === '', 'a second choice can stand without a first');
ok(picksChanges({ a: [{ name: 'New', new: true }] }, rows).error, 'someone new needs an email');
ok(picksChanges({ a: [{ name: 'Ana', email: 'not-an-email' }] }, rows).error, 'an email must look right');
ok(picksChanges({ a: [{ email: 'x@example.org' }] }, rows).error, 'a choice needs a name');
ok(picksChanges([], rows).error, 'picks must be by slot');
