// Ad Campaigns' check (lib/ops/adsnext.js), pure: no network. node scripts/ops-test/ads-check.mjs
// The fixtures are the page as it stood on 17 Dec 2026: two campaigns running in Meta but still "planned" in the plan, Embodied
// Anatomy starting in ten days unbuilt and without its pay-what-you-can window.
import assert from 'node:assert/strict';
import { adsCheck, liveFor, stateOf, SOON_DAYS } from '../../lib/ops/adsnext.js';

let fails = 0;
const ok = (name, f) => { try { f(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n', e.message); } };
const today = '2026-12-17';
const C = (o, row = 1) => ({ row, kind: 'pwyc', status: 'planned', metaId: '', slug: '', landing: '', feeds: '', ends: '', ...o });
const set = (verdict, name = 'Set') => ({ name, rule: { verdict, text: verdict === 'pause' ? 'Pause: 0.80× over three days, under 1.2×.' : 'x' } });
const L = o => ({ id: '1', running: true, kind: 'purchase', needs: [], adsets: [set('hold')], w: { spend_cents: 0, revenue_cents: 0, leads: 0, purchases: 0 }, ...o });

const plan = [
  C({ campaign: 'PWYC 1: Śiva Sūtras', starts: '2026-12-01', ends: '2026-12-26' }, 2),
  C({ campaign: 'Meditation Resolution (MR27)', kind: 'resolution', starts: '2026-12-10', ends: '2027-01-05' }, 3),
  C({ campaign: 'PWYC 2: Embodied Anatomy', starts: '2026-12-27', ends: '2027-01-09', slug: 'embodied-anatomy' }, 4),
  C({ campaign: 'Meditation Pass', kind: 'pass', starts: '2027-01-06', landing: '/pass' }, 5),
  C({ campaign: 'Wisdom School: Feb 2 lecture', kind: 'wisdom', starts: '2027-01-19', landing: '/ws' }, 6),
  C({ campaign: 'Vasanta Navarātri', kind: 'event', starts: '2027-02-15' }, 7),
];
const live = { rules_by: 'make', rules: { pause_below: 1.2, lead_raise_at_cents: 200, lead_off_above_cents: 400 }, campaigns: [
  L({ id: 'q', name: 'Practice Quiz · Leads · December 2026', kind: 'lead', w: { spend_cents: 17824, leads: 235, revenue_cents: 0 }, adsets: [set('raise')] }),
  L({ id: 's', name: 'EP — On Demand PWYC — Oct 2026 — Śiva Sūtras', w: { spend_cents: 7087, revenue_cents: 8575, purchases: 11 }, needs: ['An ad set has no end date'] }),
  L({ id: 'm', name: 'EP — Meditation Resolution 2027 — Sales (MR27)', w: { spend_cents: 6173, revenue_cents: 22100, purchases: 10 } }),
  L({ id: 'old', name: 'Old thing', running: false }),
] };

ok('the plan is matched to Meta by name, code or id', () => {
  assert.equal(liveFor(plan[0], live.campaigns).id, 's');
  assert.equal(liveFor(plan[1], live.campaigns).id, 'm');
  assert.equal(liveFor({ campaign: 'Anything', metaId: 'q' }, live.campaigns).id, 'q');
  assert.equal(liveFor(plan[3], live.campaigns), null);
  assert.equal(liveFor({ campaign: 'Pass' }, live.campaigns), null);   // too short to match on
});

ok('17 Dec: what needs doing, in order', () => {
  const r = adsCheck({ campaigns: plan, live, windows: [], proposals: 0, today });
  assert.deepEqual(r.todo.map(t => t.key), ['needs-s', 'build-4']);
  assert.match(r.todo[1].why, /in 10 days \(27 Dec\).*no pay-what-you-can window yet, not built in Meta yet\./);
  assert.equal(r.todo[1].tone, 'soon');
  assert.equal(r.headline, '2 things need you');   // Meditation Pass (6 Jan) is past two weeks: in Coming up, not a to-do
  assert.equal(r.tone, 'risk');
  assert.deepEqual(r.quietlyRunning, ['PWYC 1: Śiva Sūtras', 'Meditation Resolution (MR27)']);   // no false "should have started"
  assert.ok(!r.todo.some(t => t.key.startsWith('late')));
  assert.deepEqual(r.ahead.map(c => c.campaign), ['PWYC 2: Embodied Anatomy', 'Meditation Pass', 'Wisdom School: Feb 2 lecture']);   // Navarātri is past six weeks
  assert.equal(r.running.length, 3);
  assert.equal(r.numbers.sales.text, '2.31×');
  assert.equal(r.numbers.sales.tone, 'ok');
  assert.equal(r.numbers.leads.text, '$0.76');
  assert.equal(r.numbers.spend.text, '$310.84');
});

ok('late, built and not, and Ops proposals count', () => {
  const p = [C({ campaign: 'PWYC 3: The Inner Saboteur', starts: '2026-12-15', ends: '2026-12-28' }, 9), C({ campaign: 'PWYC 4: Intro to Sanskrit', starts: '2026-12-16', ends: '2026-12-29', metaId: '77' }, 10)];
  const r = adsCheck({ campaigns: p, live: { campaigns: [] }, proposals: 2, today });
  assert.deepEqual(r.todo.map(t => [t.key, t.button]), [['late-9', 'Build it'], ['late-10', 'Switch it on']]);
  assert.equal(r.headline, '4 things need you');
});

ok('pause to-do only when people run the rules', () => {
  const lv = { rules_by: 'make', campaigns: [L({ id: 'x', name: 'A sales campaign', adsets: [set('pause', 'Cold 1')] })] };
  assert.equal(adsCheck({ campaigns: [], live: lv, today }).todo.length, 0);
  const r = adsCheck({ campaigns: [], live: { ...lv, rules_by: 'nobody' }, today });
  assert.equal(r.todo[0].title, 'Pause “Cold 1” in A sales campaign');
  assert.equal(r.todo[0].why, '0.80× over three days, under 1.2×.');
});

ok('nothing to do, and Meta unreadable', () => {
  const r = adsCheck({ campaigns: [C({ campaign: 'Far away', starts: '2027-03-01' })], live: { campaigns: [] }, today });
  assert.equal(r.headline, 'Nothing needs you today');
  assert.equal(r.tone, 'ok');
  const n = adsCheck({ campaigns: plan, live: null, today });
  assert.equal(n.headline, '1 thing needs you');   // the plan still says what to build; no false "should have started" without Meta
  assert.match(n.sub, /^These are what Ops could see\. Meta didn’t answer/);
  assert.equal(adsCheck({ campaigns: [], live: null, today }).headline, 'Couldn’t read Meta just now');
  const blindPlan = adsCheck({ campaigns: [], live: { campaigns: [] }, today, planOk: false });
  assert.equal(blindPlan.headline, 'Couldn’t read the plan just now');   // never "Nothing needs you" when the plan didn't answer
  assert.equal(blindPlan.tone, '');
});

ok('a campaign starting within five days is urgent', () => {
  const r = adsCheck({ campaigns: [C({ campaign: 'PWYC 2: Embodied Anatomy', starts: '2026-12-20' })], live: { campaigns: [] }, today });
  assert.equal(r.todo[0].tone, 'risk');
  assert.match(r.todo[0].why, /in 3 days/);
  assert.equal(SOON_DAYS, 14);
});

ok('new ad creative is a to-do, after what costs money and before building', () => {
  const fresh = [{ kind: 'image', uploaded_by: 'Jacob Kyle', for_campaign: 'PWYC 2: Embodied Anatomy' }, { kind: 'image', uploaded_by: 'Jacob Kyle' }, { kind: 'video', uploaded_by: 'Jacob Kyle' }];
  const r = adsCheck({ campaigns: plan, live, windows: [], today, fresh });
  assert.deepEqual(r.todo.map(t => t.key), ['needs-s', 'creative', 'build-4']);
  assert.equal(r.todo[1].title, 'New ad creative: 2 pictures and 1 video from Jacob Kyle');
  assert.match(r.todo[1].why, /^For PWYC 2: Embodied Anatomy\. Use them/);
  assert.equal(r.todo[1].href, '/ops/publish?view=library&s=ads');
  assert.equal(adsCheck({ campaigns: [], live: { campaigns: [] }, today }).todo.length, 0);
});

ok('one word per running campaign', () => {
  assert.equal(stateOf({ adsets: [set('hold'), set('pause')] }).word, 'Losing money');
  assert.equal(stateOf({ adsets: [set('raise')] }).word, 'Doing well');
  assert.equal(stateOf({ adsets: [set('early'), set('early')] }).word, 'Too early to tell');
  assert.equal(stateOf({ adsets: [] }).word, 'Not judged');
  assert.equal(stateOf({ adsets: [], w: { measure: { type: 'roas', value: 0.6 } } }, { pause_below: 1.2, raise_at: 1.5 }).word, 'Losing money');   // no ad set numbers yet: the campaign's week
  assert.equal(stateOf({ adsets: [], w: { measure: { type: 'roas', value: 2.2 } } }, { pause_below: 1.2, raise_at: 1.5 }).text, '2.20× back over seven days.');
  assert.equal(stateOf({ adsets: [], w: { measure: { type: 'cpl', value: 76 } } }, { lead_raise_at_cents: 150 }).word, 'Doing well');
});

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
