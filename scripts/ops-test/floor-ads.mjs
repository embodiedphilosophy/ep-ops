// The revenue floor's ad side and the removal of the old "protect" shaping, in node (`source scripts/ops-test/env.sh` first). Nothing real is contacted: the libraries run in this process against an
// in-process Postgres (PGlite) and the mock Revenue & Metrics sheet.
//
// THE DESIGNED ACCOUNT (today 2026-11-18, so this month so far is Nov 1..18 = 18 days and "the last 7 full days" are Nov 11..17). Meta's daily numbers are the same every day (dollars):
//   A  sales, tagged "cw", real sales can be matched: spend 100, Meta says revenue 250     Kit says (cents): Nov 3 30,000 · Nov 10 20,000 · Nov 12 25,000  (Nov 10 is before the last 7 days)
//   B  sales, no tag:                               spend  50, Meta says revenue  80
//   D  sales, tag "dup" (shared with E):            spend  20, Meta says revenue  40      -> the tag is shared, so no match: Meta's number
//   E  sales, tag "dup" (shared with D):            spend  40, Meta says revenue  60
//   F  not in the campaign list (objective unknown), no tag:  spend 10, Meta says revenue 20 -> counted (it has sales)
//   C  sign-ups (a lead campaign):                  spend  30, revenue 0                   -> left out of everything (not judged on return)
// BY HAND, this month so far (18 days):  A real 75,000c = $750 (Kit: 30,000 + 20,000 + 25,000)  B 18 x 80 = 1,440  D 18 x 40 = 720  E 18 x 60 = 1,080  F 18 x 20 = 360  -> $4,350; spend 18 x (100+50+20+40+10) = $3,960.
//   Mixed: one campaign real, four on Meta's number. Last 7 days: A real 25,000c = $250 (only Nov 12 is inside Nov 11..17)  B 560  D 280  E 420  F 140 -> $1,650; spend 7 x 220 = $1,540; return 1,650 / 1,540 = 1.0714.
//   If real sales could not be read at all (null): every campaign on Meta's number: this month 18 x (250+80+40+60+20) = 8,100; last 7 days 7 x 450 = 3,150.
//   If Kit and Circle show NO purchase with any tag ("tagging does not work"): the same, Meta's number for all.
//   If A's tag is matched but nothing sold with it in the window: A counts 0 (real sales can only lower a judgement): this month 3,600, last 7 days 1,400.
import { adFactsFrom, getFloorBasis, saveFloorBasis, forgetFloorReads } from '../../lib/ops/adsfloor.js';
import { tagCounts } from '../../lib/ops/adsrealsales.js';
import { decideCampaign } from '../../lib/ops/adsrules.js';
import { buildDigest } from '../../lib/ops/adsdigest.js';
import { adsViewOf, floorFrom, subscriptionsFrom } from '../../lib/ops/floormath.js';
import { addDays, nyDate } from '../../lib/ops/adssync.js';
import fs from 'node:fs';
process.removeAllListeners('warning');
for (const k of ['DATABASE_URL', 'POSTGRES_URL']) delete process.env[k];
if (process.env.ADS_TEST_DB !== 'pglite') { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
let bad = 0, good = 0;
const ck = (n, c, extra = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, extra); } };

const TODAY = '2026-11-18', MONTH = '2026-11';
const daysOf = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
const book = { A: [100, 250], B: [50, 80], D: [20, 40], E: [40, 60], F: [10, 20], C: [30, 0] };
const rows = Object.entries(book).flatMap(([id, [sp, rev]]) => daysOf('2026-10-20', TODAY).map(date => ({ date, campaign_id: id, spend_cents: sp * 100, revenue_cents: rev * 100, purchases: rev ? Math.round(rev / 20) : 0 })));
const goals = new Map([['A', 'Purchase'], ['B', 'Purchase'], ['D', 'Purchase'], ['E', 'Purchase'], ['C', 'Lead']]);   // F is not in the list
const tagBy = new Map([['A', 'cw'], ['D', 'dup'], ['E', 'dup']]);
const tags = tagCounts([...tagBy].map(([id, t]) => ({ meta_campaign_id: id, utm: { utm_campaign: t } })));
const kit = list => ({ ok: true, note: '', rows: list.map(([day, cents, tag]) => ({ day, count: 1, cents, utm_campaign: tag })) });
const sales = (list, o = {}) => ({ kit: kit(list), circle: { ok: false, note: 'off', rows: [] }, readable: true, tagged: list.some(x => x[2]), ...o });
const facts = (s, extra = {}) => adFactsFrom({ rows, goalOf: id => goals.get(id), tagOf: id => tagBy.get(id) || '', sales: s, tags, month: MONTH, today: TODAY, ...extra });
const S = sales([['2026-11-03', 30000, 'cw'], ['2026-11-10', 20000, 'cw'], ['2026-11-12', 25000, 'cw'], ['2026-11-05', 99900, 'someone-elses-tag'], ['2026-10-30', 77700, 'cw']]);

console.log('-- where the ads’ numbers come from');
{
  const f = facts(S);
  ck('this month so far (Nov 1..18): $4,350 of revenue on $3,960 of spend; A on real sales, the other four on Meta’s number: a mix', f.ok && f.mtd.revenue_cents === 435000 && f.mtd.spend_cents === 396000 && f.mtd.source === 'mixed' && f.mtd.real_campaigns === 1 && f.mtd.meta_campaigns === 4, JSON.stringify(f.mtd));
  ck('the last 7 full days (Nov 11..17): $1,650 on $1,540 of spend, spent on all 7 days', f.last7.revenue_cents === 165000 && f.last7.spend_cents === 154000 && f.last7.days_with_spend === 7 && f.window.from === '2026-11-11' && f.window.to === '2026-11-17', JSON.stringify(f.last7));
  ck('a sale of someone else’s tag, and last month’s sale of A’s tag, are not counted for A', f.mtd.revenue_cents === 435000);
  ck('the lead campaign is left out of the revenue, the spend and the return (not judged on return)', f.mtd.spend_cents === 396000);
  ck('a tag two campaigns share (D and E) cannot say whose sale it is: both use Meta’s number', f.mtd.meta_campaigns === 4 && f.last7.meta_campaigns === 4);
  const none = facts(null);
  ck('real sales unreadable: every campaign on Meta’s number: $8,100 this month, $3,150 in 7 days; source "meta"', none.mtd.revenue_cents === 810000 && none.last7.revenue_cents === 315000 && none.mtd.source === 'meta' && none.mtd.real_campaigns === 0, JSON.stringify(none.mtd));
  const untagged = facts(sales([['2026-11-03', 30000, '']]));
  ck('no purchase anywhere carries a tag (tagging is not working): Meta’s number for all', untagged.mtd.revenue_cents === 810000 && untagged.mtd.source === 'meta');
  const zero = facts(sales([['2026-09-01', 100, 'cw']]));
  ck('A is matched but nothing sold with its tag in the window: A counts 0 (real sales can only lower a judgement): $3,600 this month, $1,400 in 7 days', zero.mtd.revenue_cents === 360000 && zero.last7.revenue_cents === 140000 && zero.mtd.real_campaigns === 1, JSON.stringify([zero.mtd, zero.last7]));
  ck('one campaign never uses both: the real count is exactly the campaigns with a match, the rest are Meta', f.mtd.real_campaigns + f.mtd.meta_campaigns === 5 && f.last7.real_campaigns + f.last7.meta_campaigns === 5);
  const a = facts(S, { today: '2026-11-18' }), b = facts(S, { today: '2026-11-18' });
  ck('the same books give the same answer', JSON.stringify(a) === JSON.stringify(b));
  const early = adFactsFrom({ rows, goalOf: id => goals.get(id), tagOf: id => tagBy.get(id) || '', sales: null, tags, month: '2026-11', today: '2026-11-01' });
  ck('on the 1st this month so far is just today; the last 7 days are the end of last month', early.mtd.spend_cents === 22000 && early.last7.days_with_spend === 7, JSON.stringify(early.mtd));
  const quiet = adFactsFrom({ rows: [], goalOf: () => 'Purchase', tagOf: () => '', sales: null, tags, month: MONTH, today: TODAY });
  ck('no results at all: zero, source none, no days with spend', quiet.ok && quiet.mtd.revenue_cents === 0 && quiet.mtd.source === 'none' && quiet.last7.days_with_spend === 0);
}

console.log('-- the one setting: what the floor asks for');
{
  const logged = [], log = async (...a) => logged.push(a);
  ck('the starting point is the bare minimum', (await getFloorBasis()) === 'bare');
  let r = await saveFloorBasis('target', 'Jacob Kyle', log);
  ck('a director chooses the target: saved, read back, logged once with who and from → to', r.changed === true && (await getFloorBasis()) === 'target' && logged.length === 1 && logged[0][0] === 'Jacob Kyle' && logged[0][4] === 'bare minimum' && logged[0][5] === 'target', JSON.stringify(logged));
  r = await saveFloorBasis('target', 'Jacob Kyle', log);
  ck('choosing it again changes nothing and logs nothing', r.changed === false && logged.length === 1);
  let err = ''; try { await saveFloorBasis('everything', 'x', log); } catch (e) { err = e.message; }
  ck('anything else is refused in plain words', /bare minimum or the target/.test(err) && (await getFloorBasis()) === 'target');
  await saveFloorBasis('bare', 'Jacob Kyle', log);
  ck('and back again', (await getFloorBasis()) === 'bare' && logged.length === 2);
  forgetFloorReads();
}

console.log('-- the old shaping is gone: the morning rules are exactly the plain rules');
{
  const now = new Date('2026-11-18T13:30:00Z'), today = nyDate(now), day = k => addDays(today, -k);
  const camp = { id: 'c1', goal: 'Purchase', budget_mode: 'per_adset' };
  const set = (id, pos, name) => ({ id, position: pos, status: 'on', meta_adset_id: `m${id}`, audience_name: `Interests · ${name}`, daily_budget_cents: 2000, budget_ceiling_cents: 0, campaign_id: 'c1' });
  const adsets = [set('a1', 1, 'Yoga'), set('a2', 2, 'Meditation'), set('a3', 3, 'Philosophy')];
  const rowsFor = (id, spend, revenue) => [1, 2, 3].map(k => ({ date: day(k), adset_id: id, ad_id: '', spend_cents: spend, revenue_cents: revenue, purchases: 2, leads: 0 }));
  const r = [...rowsFor('a1', 10000, 18000), ...rowsFor('a2', 10000, 23000), ...rowsFor('a3', 10000, 5000)];
  const rule = { metric: 'roas', raise_threshold: 1.5, off_threshold: 0.8, raise_pct: 20, raise_every_hours: 48, ceiling_cents: 0, off_min_spend_cents: 1000, pause_weakest_after_days: 0 };
  const lifetime = adsets.map(a => ({ adset_id: a.id, spend_cents: 90000 })), real = { readable: true, attributable: true, factor: 1, roas: 1.8, spend_cents: 30000, count: 6, cents: 54000 };
  const run = o => decideCampaign({ campaign: camp, adsets, ads: [], rule, rows: r, lifetime, actions: [], now, live: false, real, ...o });
  const kinds = ds => ds.map(d => `${d.adset_id}:${d.kind}`).join(' '), plain = run();
  ck('the plain rules: a1 (1.8×) raised, a2 (2.3×) raised, a3 (0.5×) turned off', kinds(plain) === 'a1:raise_budget a2:raise_budget a3:turn_off', kinds(plain));
  const stray = run({ shape: { on: true, protect: true, min_return: 2, reasons: ['x'] } });
  ck('a stray "shape" argument (the old protect shaping) changes nothing at all: same decisions, same words', JSON.stringify(stray) === JSON.stringify(plain));
  ck('no decision anywhere mentions the month being short, or the setting that used to hold a raise back', !/short of covering|shape the morning rules/.test(JSON.stringify(stray)));
  const src = fs.readFileSync(new URL('../../lib/ops/adsrules.js', import.meta.url), 'utf8');
  ck('the morning rules no longer take a shape, and the file never mentions the old setting', !/\bshape\b/.test(src.replace(/\/\/[^\n]*/g, '')) && !/forecastrules|SHORT_REASON/.test(src));
  ck('the old file is gone', !fs.existsSync(new URL('../../lib/ops/forecastrules.js', import.meta.url)));
}

console.log('-- the digest');
{
  const subs = subscriptionsFrom([['Month', 'Total sub rev'], ['2026-10', '$15,911.80']]);
  const launches = [{ line: 'Cyber Monday campaign', word: 'cyber', plan: 10000, started: false, counted: 5000 }];
  const floor = floorFrom({ forecast: { month: MONTH, today: TODAY, phase: 'current', days_left: 12, break_even: { operating: 40000, full: 52000 }, revenue: { launches } }, subs, tagged: [], basis: 'bare', ads: facts(S) });
  const view = adsViewOf(floor), widen = [{ offer: 'Kali winter', adjusted_return: 2, purchases: 31, strength: 'Strong' }];
  ck('the designed floor is behind (so the digest has something to say)', view.status === 'behind', view.headline);
  const run = { locks: { open: true }, campaigns: [] };
  const empty = await buildDigest({ run, base: 'https://x.example', now: new Date('2026-11-18T13:30:00Z'), floor: { view, widen } }).catch(e => ({ error: e.message }));
  // with no campaigns in this database the digest has no campaign sections: only the floor can make it
  ck('behind with nothing else to report: a digest still goes, about the floor', empty && !empty.error && /behind the revenue floor/.test(empty.subject) && empty.sections.length === 0, JSON.stringify(empty).slice(0, 200));
  ck('it says the gap, what the ads must bring and have brought, the strongest room to widen and that nothing changes by itself', /Behind the floor by about/.test(empty.html) && /must bring about \$/.test(empty.html) && /Kali winter \(2× on 31 purchases, strong evidence\)/.test(empty.html) && /Nothing changes by itself/.test(empty.html), empty.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 500));
  ck('no cost, pay, subscription or break-even figure is in it', !/15,?911|40,000|52,000|MRR|payroll/i.test(empty.html));
  const onPace = { ...view, status: 'on_pace', headline: 'On pace: the ads are expected to bring about $19,000 of the $19,088 the month needs from them.' };
  ck('on pace or ahead: no digest on its own (nothing to report), and nothing about the floor is forced on a day with real news', (await buildDigest({ run, base: 'https://x.example', floor: { view: onPace, widen: [] } })) === null);
  ck('without a floor, nothing about one', (await buildDigest({ run, base: 'https://x.example' })) === null);
}
console.log(`floor-ads: ${good} ok, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
