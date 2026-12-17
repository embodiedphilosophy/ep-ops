// Marketing (Dec 2026): the pure rules in lib/ops/marketing.js. No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/marketing.mjs
import assert from 'node:assert/strict';
import { funnelOf, emailRows, plannedDateOf, needsOf, emailGroups, monthStrip, comingUp, notBuiltBy, needsFor, hintFor, emailLesson, isBuilt } from '../../lib/ops/marketing.js';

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



ok('Email Promotions in five orders', () => {
  const E = (o) => ({ x: { kit_id: o.id, subject: o.id, event_title: o.ev || '', program: '', when: o.when || '', date: o.date || '', planned: o.planned || '' } });
  const g = { dated: [{ ...E({ id: 'late', planned: '2026-12-10' }).x }, { ...E({ id: 'd20', planned: '2026-12-20', ev: 'Kālī' }).x }], undated: [E({ id: 'nodate' }).x],
    scheduled: [E({ id: 's19', date: '2026-12-19', when: '2026-12-19T15:00:00Z', ev: 'Kālī' }).x, E({ id: 'sold', date: '2026-12-16', when: '2026-12-16T15:00:00Z' }).x], sent: [E({ id: 'sent', date: '2026-12-10', ev: 'Kālī' }).x], reminders: [] };
  const ids = v => v.rows.map(r => r.x.kit_id).join();
  assert.equal(ids(emailRows(g, 'date', '2026-12-17')), 'late,s19,d20,nodate');   // a passed draft date stays (it needs doing); no-date last; nothing sent
  assert.equal(ids(emailRows(g, 'unscheduled', '2026-12-17')), 'late,d20,nodate');
  assert.equal(ids(emailRows(g, 'sent', '2026-12-17')), 'sent');
  const p = emailRows(g, 'program', '2026-12-17').groups;
  assert.equal(p[0].name, 'Kālī'); assert.equal(p.at(-1).name, 'Not linked to a program'); assert.equal(p[0].rows.map(r => r.x.kit_id).join(), 'sent,s19,d20');
});

ok('the funnel: each kind on its rung, what runs and what is next', () => {
  const f = funnelOf([{ campaign: 'Quiz', kind: 'quiz', status: 'running' }, { campaign: 'PWYC 2', kind: 'pwyc', status: 'planned', starts: '2026-12-27' }, { campaign: 'PWYC 1', kind: 'pwyc', status: 'stopped', starts: '2026-12-13' },
    { campaign: 'Pass', kind: 'pass', status: 'planned', starts: '2027-01-06' }, { campaign: 'Kālī', kind: 'enrolment', status: 'running' }], '2026-12-17');
  assert.deepEqual(f.map(r => r.name), ['Ways in', 'A first habit', 'Going deeper', 'Commitment']);
  assert.equal(f[0].running.map(c => c.campaign).join(), 'Quiz'); assert.equal(f[0].next.campaign, 'PWYC 2');
  assert.equal(f[1].next.campaign, 'Pass'); assert.equal(f[2].running.length + (f[2].next ? 1 : 0), 0); assert.equal(f[3].running[0].campaign, 'Kālī');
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
