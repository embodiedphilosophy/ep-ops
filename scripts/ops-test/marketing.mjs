// Marketing (Dec 2026): the pure rules in lib/ops/marketing.js. No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/marketing.mjs
import assert from 'node:assert/strict';
import { plannedDateOf, needsOf, emailGroups, programStarts, monthWeeks, shiftMonth, monthStrip, comingUp, notBuiltBy, needsFor, hintFor, emailLesson, isBuilt } from '../../lib/ops/marketing.js';

const today = '2026-12-17';
let n = 0, id = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('the send date in a note', () => {
  assert.equal(plannedDateOf('MedRes→WS · registrants · Tue 5 Jan · CHECK before scheduling: add live link + time', today), '2027-01-05');
  assert.equal(plannedDateOf('WS monthly cycle · Feb · "Now on demand" · send Thu 4 Feb · main list', today), '2027-02-04');
  assert.equal(plannedDateOf('[E051] Road to Resolution 3 · send Mon Dec 28 · everyone', today), '2026-12-28');
  assert.equal(plannedDateOf('MEMBERS INVITE · Mon Dec 14 · WS/Plus', today), '2026-12-14');               // past, within 60 days
  assert.equal(plannedDateOf('WR3 · MOVED · send Fri Jan 15 2027. BEFORE SENDING: exclude', today), '2027-01-15');
  assert.equal(plannedDateOf('[SS-KALI-1HR S8] Wed Mar 17 2027 · session 9am', today), '2027-03-17');
  assert.equal(plannedDateOf('Our final session, with Tova', today), '');
  assert.equal(plannedDateOf('', today), '');
  assert.equal(plannedDateOf('Feb 30', today), '');                                                        // not a day
});

ok('what an email still needs', () => {
  assert.equal(needsOf('x', 'WS monthly cycle · send Tue 26 Jan · CHECK: add teacher + time'), 'Add teacher + time');
  assert.equal(needsOf('x', 'MedRes→WS · Tue 5 Jan · CHECK before scheduling: add live link + time, exclude WS members'), 'Add live link + time, exclude WS members');
  assert.equal(needsOf('x', 'send Mon Dec 28 · Jake to confirm the scholarship line + $27/$54/$108'), 'The scholarship line + $27/$54/$108');
  assert.equal(needsOf('[NEEDS CONTENT] Imagination', ''), 'Its content');
  assert.equal(needsOf('x', 'MedRes 2027 · 4 of 6 · Wed 6 Jan'), '');
});

ok('the three groups of emails', () => {
  const e = (o) => ({ kit_id: String(id++), subject: 's', description: '', state: 'draft', date: '', when: '', kind: 'other', flags: [], archived: false, ...o });
  const g = emailGroups([
    e({ subject: 'After five mornings', description: 'Wed 6 Jan' }),
    e({ subject: 'We begin tomorrow', description: 'two versions' }),
    e({ subject: 'WR1 old', flags: ['stale'] }),
    e({ state: 'scheduled', when: '2026-12-29T15:00:00Z', date: '2026-12-29', subject: '5 Days' }),
    e({ state: 'scheduled', when: '2027-01-27T13:00:00Z', kind: 'reminder', subject: 'We begin in one hour' }),
    e({ state: 'sent', when: '2026-12-15T15:00:00Z', date: '2026-12-15', subject: 'Invite' }),
    e({ state: 'sent', when: '2026-10-01T15:00:00Z', date: '2026-10-01', subject: 'Old' }),
    e({ state: 'scheduled', archived: true }),
  ], today);
  assert.deepEqual(g.dated.map(x => x.subject), ['After five mornings']);
  assert.equal(g.dated[0].planned, '2027-01-06');
  assert.deepEqual(g.undated.map(x => x.subject), ['We begin tomorrow']);
  assert.deepEqual(g.scheduled.map(x => x.subject), ['5 Days']);
  assert.equal(g.reminders.length, 1);
  assert.deepEqual(g.sent.map(x => x.subject), ['Invite']);
  assert.equal(g.stale, 1);
});

ok('a program begins once', () => {
  const ev = [
    { date: '2027-01-27', title: 'The Many Faces of Kālī', series: 'kali', track: 'SS' },
    { date: '2027-02-03', title: 'The Many Faces of Kālī', series: 'kali', track: 'SS' },
    { date: '2027-01-04', title: 'Meditation Mondays', track: 'MM' },
    { date: '2027-01-12', title: 'The Scattered Mind', track: 'WS' },
    { date: '2027-01-14', title: 'Cancelled thing', track: 'WS', status: 'Cancelled' },
    { date: '2026-12-02', title: 'Fall term', series: 'fall', track: 'SS' }, { date: '2027-01-06', title: 'Fall term', series: 'fall', track: 'SS' },
  ];
  assert.deepEqual(programStarts(ev, '2027-01-01', '2027-01-31').map(x => x.title), ['The Scattered Mind', 'The Many Faces of Kālī']);
});

ok('a month as weeks', () => {
  const w = monthWeeks('2027-01');
  assert.equal(w[0][0].date, '2026-12-28'); assert.equal(w[0][4].date, '2027-01-01');
  assert.equal(w.length, 5); assert.equal(w[4][6].date, '2027-01-31');
  assert.equal(shiftMonth('2026-12', 1), '2027-01'); assert.equal(shiftMonth('2027-01', -1), '2026-12');
});

const C = (o) => ({ campaign: 'x', kind: 'pwyc', status: 'planned', starts: '', ends: '', meta_campaign_id: '', landing: '', slug: '', feeds: '', ...o });
ok('the month strip', () => {
  const s = monthStrip([
    C({ campaign: 'Quiz', kind: 'quiz', status: 'running' }),
    C({ campaign: 'Embodied Anatomy', starts: '2026-12-27', ends: '2027-01-09' }),
    C({ campaign: 'Inner Saboteur', starts: '2027-01-10', ends: '2027-01-23' }),
    C({ campaign: 'Sanskrit', starts: '2027-01-24', ends: '2027-02-06' }),
    C({ campaign: 'Old', starts: '2026-11-01', ends: '2026-11-14' }),
    C({ campaign: 'Stopped', kind: 'event', status: 'stopped', starts: '2027-01-01', ends: '2027-01-20' }),
  ], '2027-01');
  assert.equal(s.days, 31);
  const pw = s.lanes.find(l => l.name === 'Pay what you can');
  assert.equal(pw.lines, 1);
  assert.deepEqual(pw.bars.map(b => [b.campaign, b.a, b.b]), [['Embodied Anatomy', 1, 9], ['Inner Saboteur', 10, 23], ['Sanskrit', 24, 31]]);
  assert.equal(s.lanes.find(l => l.name === 'Always on').bars[0].running, true);
  assert.equal(s.lanes.some(l => l.name === 'Moments'), false);
});

ok('coming up and not built', () => {
  const rows = [C({ campaign: 'A', starts: '2026-12-27' }), C({ campaign: 'B', starts: '2027-01-06', meta_campaign_id: '123' }), C({ campaign: 'C', starts: '2027-03-01' }), C({ campaign: 'D', starts: '2027-01-10', status: 'running' })];
  assert.deepEqual(comingUp(rows, today).map(x => x.campaign), ['A', 'B', 'C']);
  assert.deepEqual(notBuiltBy(rows, today, 40).map(x => x.campaign), ['A']);
  assert.equal(isBuilt(rows[1]), true);
  const c = C({ starts: '2027-01-10', ends: '2027-01-23', slug: 'inner-saboteur' });
  assert.deepEqual(needsFor(c, [{ slug: 'inner-saboteur', starts: '2027-01-10', ends: '2027-01-23', publish: 'TRUE' }]).map(x => [x.key, x.done]), [['page', true], ['price', true], ['meta', false]]);
  assert.equal(needsFor(c, [{ slug: 'inner-saboteur', starts: '2027-01-11', ends: '2027-01-23' }]).find(x => x.key === 'price').text, 'Pay-what-you-can window has other dates');
  assert.equal(needsFor(c, []).find(x => x.key === 'price').done, false);
  assert.equal(needsFor({ ...c, kind: 'pass', metaId: '9' }).find(x => x.key === 'meta').done, true);
});

ok('the hint that fits', () => {
  const f = [{ label: 'Ads in ad sets with $20 to $49 a day', text: 'a day' }, { label: 'Ads about Tibetan Book of the Dead', text: 'tbd' }, { label: 'Ads about Navarātri', text: 'nav' }];
  assert.equal(hintFor({ campaign: 'PWYC 9: Tibetan Book of the Dead' }, f).text, 'tbd');
  assert.equal(hintFor({ campaign: 'Vasanta Navarātri' }, f).text, 'nav');
  assert.equal(hintFor({ campaign: 'Meditation Pass' }, f).text, 'a day');
  assert.equal(hintFor({ campaign: 'x' }, []), null);
});

ok('the email lesson', () => {
  const l = emailLesson([{ subject: 'big', recipients: 70000, opens: 35000, clicks: 350 }, { subject: 'last call', recipients: 344, opens: 232, clicks: 153 }]);
  assert.equal(l.best.subject, 'last call'); assert.ok(Math.abs(l.bigOpen - 0.5) < 1e-9);
  assert.equal(emailLesson([{ subject: 'big', recipients: 70000, opens: 1, clicks: 1 }]), null);
});
console.log(`marketing: ${n} checks passed`);
