// Program Design › Teachers → Teacher Outreach, the pure rules (lib/ops/invitechain.js): saving the choices makes a draft for the first and holds
// the rest; changing a choice replaces only unsent ones; a no or no answer by the reply-by date lines up the next. No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/invitechain-rules.mjs
import { draftsFor, nextSteps, chainOf, letterFor, defaultReplyBy } from '../../lib/ops/invitechain.js';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const entry = { title: 'Wisdom School 2027', curriculum: [{ id: 'l1', type: 'lecture', title: 'The Scattered Mind', description: '', sid: 'E053', modules: [] },
  { id: 'p1', type: 'course', title: 'Astrology', description: '', sid: '', modules: [{ id: 'm1', title: 'Charts' }, { id: 'm2', title: '' }] }],
  picks: { l1: [{ name: 'Ana Ruiz', email: 'ana@example.org' }, { name: 'Ben Ode', email: 'ben@example.org' }, { name: 'No Email' }], p1: [{ name: 'Cy Park', email: 'cy@example.org' }], 'p1/m2': [{ name: 'Dee Lo', email: 'dee@example.org' }] },
  _dates: { E053: '2027-01-12' } };
const d = draftsFor({ series: 'ws27', entry, invites: [], who: 'Jacob Kyle', me: 'Jacob' });
const l1 = d.add.filter(r => r.chain === chainOf('ws27', 'l1'));
ok(l1.length === 2 && l1[0].status === 'draft' && l1[1].status === 'held', 'first choice a draft, second held back', JSON.stringify(l1.map(r => r.status)));
ok(d.skipped.includes('No Email'), 'a choice with no email gets no draft, and is named');
ok(l1[0].offering === 'event:E053' && l1[0].dates === '2027-01-12' && l1[0].kind === 'Lecture', 'a row with an event: the invitation is for that event, with its date');
ok(/The Scattered Mind for Wisdom School 2027/.test(l1[0].message) && /Tuesday, January 12, 2027/.test(l1[0].message) && /Jacob$/.test(l1[0].message), 'the letter names what, which program, the date and the sender', l1[0].message);
const p1 = d.add.find(r => r.chain === 'ws27|p1'), m2 = d.add.find(r => r.chain === 'ws27|p1/m2');
ok(p1?.offering === 'plan:ws27/p1' && p1.kind === 'Course', 'a pathway with no date yet: a plan invitation');
ok(m2 && /module 2/.test(m2.offering_title) && !d.add.some(r => r.chain === 'ws27|p1/m1'), 'a module with its own choice gets its own draft; one without uses the pathway’s');
// Saving again changes nothing; changing an unsent choice replaces it; a sent one is kept
const have = d.add.map((r, i) => ({ ...r, id: `F${i}` }));
const again = draftsFor({ series: 'ws27', entry, invites: have });
ok(!again.add.length && !again.cancel.length, 'saving the same choices again changes nothing');
const changed = draftsFor({ series: 'ws27', entry: { ...entry, picks: { ...entry.picks, l1: [entry.picks.l1[0], { name: 'Eve Sun', email: 'eve@example.org' }] } }, invites: have });
ok(changed.cancel.includes('F1') && changed.add.length === 1 && changed.add[0].email === 'eve@example.org' && changed.add[0].status === 'held', 'a changed second choice replaces the unsent held one');
const sentHave = have.map(r => (r.id === 'F0' ? { ...r, status: 'sent' } : r));
const swap = draftsFor({ series: 'ws27', entry: { ...entry, picks: { ...entry.picks, l1: [{ name: 'Zed', email: 'z@example.org' }, entry.picks.l1[1]] } }, invites: sentHave });
ok(!swap.cancel.includes('F0') && !swap.add.some(r => r.email === 'z@example.org'), 'a first choice already sent is never replaced');
const removed = draftsFor({ series: 'ws27', entry: { ...entry, picks: { ...entry.picks, 'p1/m2': [] } }, invites: have });
ok(removed.cancel.includes(have.find(r => r.chain === 'ws27|p1/m2').id), 'taking a module’s choice away takes its unsent draft away');
const afterNo = draftsFor({ series: 'ws27', entry: { ...entry, picks: { ...entry.picks, l1: [entry.picks.l1[0], entry.picks.l1[1], { name: 'Fay', email: 'fay@example.org' }] } }, invites: have.map(r => (r.id === 'F0' ? { ...r, status: 'declined' } : r.id === 'F1' ? { ...r, status: 'sent' } : r)) });
ok(afterNo.add[0]?.status === 'held', 'a new third choice behind a choice still waiting is held');
const firstGone = draftsFor({ series: 'ws27', entry: { ...entry, picks: { ...entry.picks, l1: [entry.picks.l1[0], { name: 'Gil', email: 'gil@example.org' }] } }, invites: have.map(r => (r.id === 'F0' ? { ...r, status: 'declined' } : r.id === 'F1' ? { ...r, status: 'cancelled' } : r)) });
ok(firstGone.add[0]?.status === 'draft', 'a new second choice after a no is a draft straight away');
// The next steps
const live = [{ id: 'A', chain: 'c', pick: '1', status: 'sent', reply_by: '2027-01-05' }, { id: 'B', chain: 'c', pick: '2', status: 'held' }, { id: 'C', chain: 'c', pick: '3', status: 'held' }];
ok(!nextSteps(live, '2027-01-05').expire.length && !nextSteps(live, '2027-01-05').ready.length, 'on the reply-by day itself nothing moves');
const n1 = nextSteps(live, '2027-01-06');
ok(n1.expire.join() === 'A' && n1.ready.map(i => i.id).join() === 'B', 'the day after: the first expires and the second becomes the draft, not the third');
const n2 = nextSteps([{ ...live[0], status: 'declined' }, { ...live[1], status: 'expired' }, live[2]], '2027-01-06');
ok(n2.ready.map(i => i.id).join() === 'C', 'after a no and no answer, the third');
ok(!nextSteps([{ ...live[0], status: 'accepted' }, live[1]], '2027-02-01').ready.length, 'after a yes nothing more is asked');
ok(!nextSteps([{ ...live[0], status: 'sent', reply_by: '' }, live[1]], '2027-02-01').expire.length, 'no reply-by date: it never expires');
ok(defaultReplyBy('2026-12-17') === '2026-12-31', 'the reply-by date is 14 days on by default');
ok(/^An invitation to teach: X$/.test(letterFor({ name: 'A', what: 'X', program: 'P' }).subject), 'the subject names what they are invited to');
// Someone new to the address book (Dec 18 2026): their draft is the informal first letter (step 'ask'), with no Yes link; everyone else's is the invitation
const fresh = draftsFor({ series: 'ws27', entry: { ...entry, picks: { l1: [{ name: 'Hana Mori', email: 'hana@example.org', new: true }, { name: 'Ben Ode', email: 'ben@example.org' }], p1: [{ name: 'Ivo Tan', email: 'ivo@example.org', new: true }] } }, invites: [], me: 'Jacob' });
const hana = fresh.add.find(r => r.email === 'hana@example.org'), ben = fresh.add.find(r => r.email === 'ben@example.org'), ivo = fresh.add.find(r => r.email === 'ivo@example.org');
ok(hana?.step === 'ask' && hana.status === 'draft' && ben?.step === '' && ben.status === 'held', 'a new first choice gets the first letter as its draft; the known second choice stays an invitation, held', JSON.stringify([hana?.step, ben?.step]));
ok(/^Dear Hana,/.test(hana.message) && /A talk for The Scattered Mind in Wisdom School 2027/.test(hana.subject) && /Tuesday 12 January/.test(hana.message) && !/link below/.test(hana.message) && /Jacob\nEmbodied Philosophy$/.test(hana.message), 'a lecture: the talk letter, naming what, the program and the date, nothing to click', `${hana.subject}\n${hana.message}`);
ok(ivo?.step === 'ask' && /^Teaching Astrology in Wisdom School 2027 with Embodied Philosophy\?$/.test(ivo.subject), 'a course: the course letter', ivo?.subject);
