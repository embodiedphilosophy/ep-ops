// The revenue floor's arithmetic (lib/ops/floormath.js and the tag columns of lib/ops/forecastmath.js), in node: no app, no mock. Designed months, worked out BY HAND below, then compared with an independent
// oracle written from the specs alone (plain loops, none of the app's code). Today is 2026-11-18 (a Wednesday; November has 30 days, so 12 days are left).
//
// THE DESIGNED MONTH (all dollars)
//  The Subscriptions tab: Aug 17,400.00 · Sep 22,865.73 · Oct 15,911.80 · Nov so far 10,771.62 (the heading row sits under two title rows; plan columns and "-" cells are there too).
//    MRR = the last full month's "Total sub rev" = 15,911.80 (this month so far, 10,771.62, is lower, so it does not replace it).
//  The Budget plan has one launch line, "Cyber Monday campaign", 10,000, whose ads have not begun: the forecast counts it at half, 5,000 (forecastmath.js LAUNCH_SHARE).
//  Tagged sales in the ledger (Source | Campaign | net): kit | cyber-week-2026: Nov 10 1,200 and Nov 12 800 (email sales of the launch, so far: 2,000); also NOT counted: a Meta sale of the same launch (3,000: it
//    belongs to the ads), a Kit sale of another campaign (500), a Kit sale of the launch on Oct 30 (900: last month) and one dated Nov 19 (after today).
//  So the launch counts 2,000 actual + (5,000 - 2,000) still expected = 5,000.
//  Needed (from the forecast): bare minimum 40,000, target 52,000.
//  ADS MUST BRING = 40,000 - 15,911.80 - 5,000 = 19,088.20 (bare)      52,000 - 15,911.80 - 5,000 = 31,088.20 (target)
//  The ads (mtd = this month so far, last7 = the last 7 full days): mtd revenue 6,000; last 7 days revenue 7,000 on spend 4,500 (return 1.5556, shown 1.56), spent on all 7 days.
//    remaining = 19,088.20 - 6,000 = 13,088.20; a day = 7,000 / 7 = 1,000; projected = 6,000 + 1,000 x 12 = 18,000; 18,000 / 19,088.20 = 0.943 -> BEHIND (under 0.95); the gap = 1,088.20.
//    spend needed at 1.5556 (7,000 / 4,500) = 13,088.20 / 1.5556 = 8,413.84 over the 12 days; today's spend a day is 4,500 / 7 = 642.86, so 7,714.29 over the 12 days: 699.55 more. The headline says
//    $1,088 behind and 1,088.20 / 1.5556 = 699.5, about $700 more ad spend would close it.
import { floorFrom, subscriptionsFrom, mrrOf, launchOf, adsViewOf, floorAlert, widenText, STATUS_LABEL } from '../../lib/ops/floormath.js';
import { ledgerFrom, compute } from '../../lib/ops/forecastmath.js';
process.removeAllListeners('warning');

let bad = 0, good = 0;
const ck = (n, c, extra = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, extra); } };
const near = (a, b, d = 0.05) => a != null && b != null && Math.abs(a - b) <= d;
const TODAY = '2026-11-18', MONTH = '2026-11';

// ---- the Subscriptions tab, as the real sheet shows it (two title rows, a blank row, then the heading row)
const SUBS = [['Subscriptions — recurring revenue by plan (net)'], ['Monthly recurring revenue from the ledger.'], [], ['Month', 'Meditation Pass', 'Wisdom School', 'Sādhana School', 'Total sub rev', 'MoM change'],
  ['2026-07', '-', '$1,000.00', '$16,000.00', '$17,000.00'], ['2026-08', '-', '$1,664.60', '$15,735.40', '$17,400.00', '-3.0%'], ['2026-09', '-', '$8,553.53', '$14,312.20', '$22,865.73', '31.4%'],
  ['2026-10', '$26.14', '$5,123.29', '$10,762.37', '$15,911.80', '-30.4%'], ['2026-11', '$27.90', '$4,101.83', '$6,641.89', '$10,771.62', '-32.3%'], ['2026-12', '-', '-', '-', '-', '-100.0%']];
const subs = subscriptionsFrom(SUBS);
ck('the Subscriptions tab is read by its headings: "Total sub rev" per month, "-" cells are nothing', subs.ok && subs.byMonth['2026-10'] === 15911.8 && subs.byMonth['2026-08'] === 17400 && subs.byMonth['2026-11'] === 10771.62, JSON.stringify(subs.byMonth));
ck('a month that is only "-" is left out', !('2026-12' in subs.byMonth));
ck('the same tab with the columns moved and the heading in capitals still reads', subscriptionsFrom([['x'], ['TOTAL SUB REV', 'MONTH'], ['$5.00', '2026-10']]).ok === false && subscriptionsFrom([['x'], ['MONTH', 'Other', 'TOTAL SUB REV'], ['2026-10', '1', '$5.00']]).byMonth['2026-10'] === 5);
ck('no Month heading, or no Total column: a plain reason, not a guess', /no “Month” heading/.test(subscriptionsFrom([['a', 'b']]).note) && /no “Total sub rev” column/.test(subscriptionsFrom([['Month', 'Plan'], ['2026-10', '5']]).note));
const mrr = mrrOf(subs, MONTH);
ck('MRR = the last full month (October 15,911.80); November so far (10,771.62) is lower so it does not replace it', mrr.ok && mrr.amount === 15911.8 && mrr.from_month === '2026-10' && mrr.so_far === 10771.62 && /October/.test(mrr.note), JSON.stringify(mrr));
ck('the last three full months are shown with it', mrr.recent.map(x => `${x.month}=${x.total}`).join() === '2026-08=17400,2026-09=22865.73,2026-10=15911.8', JSON.stringify(mrr.recent));
ck('if this month’s subscription income is already more, that is what is counted', mrrOf(subscriptionsFrom([...SUBS.slice(0, 8), ['2026-11', '', '', '', '$16,500.00']]), MONTH).amount === 16500);
ck('a last month with nothing looks back up to three months (Sep when Oct and Nov are empty)', mrrOf(subscriptionsFrom([...SUBS.slice(0, 7), ['2026-10', '-', '-', '-', '-']]), '2026-11').from_month === '2026-09');
ck('no subscription income at all in three months: counted as nothing, and says so', (m => m.ok && m.amount === 0 && /counted as nothing/.test(m.note))(mrrOf(subscriptionsFrom([['Month', 'Total sub rev'], ['2026-01', '$9']]), MONTH)));
ck('an unreadable tab: no MRR, with the tab’s own reason', (m => !m.ok && m.amount === null && /Subscriptions tab/.test(m.note))(mrrOf(subscriptionsFrom(null), MONTH)));

// ---- the ledger's tag columns (forecastmath.js ledgerFrom)
const LH = ['Date', 'Month', 'Gateway', 'Gross', 'Fees', 'Refunds', 'Net', 'Product', 'Channel', 'Customer', 'Notes', 'Key', 'Stripe', 'PayPal', 'Email', 'Source', 'Campaign'];
const row = (d, gross, source, campaign, refunds = '-') => [d, d.slice(0, 7), 'Stripe', `$${gross}.00`, '-', refunds, '', 'P', 'C', 'cus_MARKER', 'note MARKER', 'k', 'ch', '', 'buyer.marker@example.invalid', source, campaign];
const LED = [['t'], ['n'], LH,
  row('2026-11-10', 1200, 'kit', 'cyber-week-2026'), row('2026-11-12', 800, 'Kit', 'Cyber-Week-2026'), row('2026-11-11', 3000, 'meta', 'cyber-week-2026'), row('2026-11-13', 500, 'kit', 'kali-winter'),
  row('2026-10-30', 900, 'kit', 'cyber-week-2026'), row('2026-11-19', 700, 'kit', 'cyber-week-2026'), row('2026-11-14', 100, '', ''), row('2026-11-15', 250, 'someone@example.invalid', 'a sentence with an address me@example.invalid in it that is far too long to be a tag, really, far far too long for that')];
const led = ledgerFrom(LED);
ck('the ledger keeps (day, net, source, campaign) for tagged sales only, tags lower-cased', led.ok && led.tagged.length === 6 && led.tagged.every(t => Object.keys(t).sort().join() === 'campaign,day,net,source') && led.tagged[1].source === 'kit' && led.tagged[1].campaign === 'cyber-week-2026', JSON.stringify(led.tagged));
ck('an address or a sentence is never kept as a tag; an untagged sale is not kept at all', !JSON.stringify(led).match(/example\.invalid|MARKER|sentence/) && !led.tagged.some(t => t.net === 100));
ck('the ledger totals are unchanged by the tag columns', led.byDay['2026-11-10'].gross === 1200 && ledgerFrom(LED.map(r => r.slice(0, 15))).ok);

// ---- the launches
const launches = [{ line: 'Cyber Monday campaign', word: 'cyber', plan: 10000, started: false, counted: 5000 }];
const L = launchOf({ launches, tagged: led.tagged, month: MONTH, today: TODAY, daysLeft: 12 });
ck('launch revenue: 2,000 of email sales so far (not the Meta sale, not another campaign, not last month, not tomorrow) + 3,000 still expected = 5,000', L.actual_so_far === 2000 && L.expected === 3000 && L.total === 5000 && L.lines[0].actual_so_far === 2000, JSON.stringify(L));
ck('no days left: nothing more is expected, only what came in', (l => l.expected === 0 && l.actual_so_far === 2000 && l.total === 2000)(launchOf({ launches, tagged: led.tagged, month: MONTH, today: TODAY, daysLeft: 0 })));
ck('a launch whose ads are running counts only its email sales so far (the forecast expects nothing more from it)', launchOf({ launches: [{ ...launches[0], started: true, counted: 0 }], tagged: led.tagged, month: MONTH, today: TODAY, daysLeft: 12 }).total === 2000);
ck('email sales above half the plan leave nothing expected, never a negative', launchOf({ launches: [{ ...launches[0], counted: 1500 }], tagged: led.tagged, month: MONTH, today: TODAY, daysLeft: 12 }).expected === 0);
ck('no launch lines: zero', launchOf({ launches: [], tagged: led.tagged, month: MONTH, today: TODAY, daysLeft: 12 }).total === 0);

// ---- the floor
const fc = (o = {}) => ({ month: MONTH, today: TODAY, phase: 'current', days_left: 12, break_even: { operating: 40000, full: 52000 }, revenue: { launches }, ...o });
const adsOf = (o = {}) => ({ ok: true, reason: '', mtd: { revenue_cents: 600000, spend_cents: 400000, source: 'mixed', real_campaigns: 1, meta_campaigns: 2, days_with_spend: 18 },
  last7: { revenue_cents: 700000, spend_cents: 450000, days_with_spend: 7, source: 'mixed', real_campaigns: 1, meta_campaigns: 2 }, ...o });
const floor = (o = {}) => floorFrom({ forecast: fc(o.fc), subs: o.subs || subs, tagged: led.tagged, basis: o.basis || 'bare', ads: o.ads || adsOf() });

// the oracle: the spec, again, with plain loops. Money in dollars.
function oracle({ needed, mrr: m, launch, mtd, last7rev, last7spend, spendDays = 7, left = 12 }) {
  const must = Math.max(0, needed - m - launch), remaining = Math.max(0, must - mtd), rate = last7rev / 7, projected = mtd + rate * left, ret = last7spend > 0 ? last7rev / last7spend : null;
  let status;
  if (must === 0 || remaining === 0) status = 'ahead'; else if (last7spend === 0) status = 'behind'; else if (spendDays < 3) status = 'not_enough_data'; else { const r = projected / must; status = r >= 1.1 ? 'ahead' : r >= 0.95 ? 'on_pace' : 'behind'; }
  const closes = remaining === 0 ? true : ret == null ? null : ret >= 1.2;
  const amount = remaining === 0 ? 0 : ret != null && ret >= 1.2 ? remaining / ret : null;
  return { must, remaining, rate, projected, gap: Math.max(0, must - projected), ret, status, closes, amount, perDay: left ? remaining / left : null, extra: amount == null ? null : Math.max(0, amount - (last7spend / 7) * left) };
}
const same = (f, x, tag) => {
  ck(`${tag}: ads must bring, remaining, pace and projection match the oracle`, near(f.ads_must_bring, x.must) && near(f.remaining_needed, x.remaining) && near(f.pace.daily_rate, x.rate) && near(f.pace.projected_by_month_end, x.projected) && near(f.pace.gap, x.gap), JSON.stringify([f.ads_must_bring, f.remaining_needed, f.pace, x]));
  ck(`${tag}: status ${x.status}`, f.status === x.status && f.label === STATUS_LABEL[x.status], `${f.status} vs ${x.status}`);
  if (x.amount != null) ck(`${tag}: spend needed ${x.amount.toFixed(2)} over the days left, ${x.extra.toFixed(2)} more than today’s pace`, near(f.spend_needed.amount, x.amount, 0.02) && near(f.spend_needed.extra, x.extra, 0.05), JSON.stringify(f.spend_needed));
};
{
  const f = floor();
  const x = oracle({ needed: 40000, mrr: 15911.8, launch: 5000, mtd: 6000, last7rev: 7000, last7spend: 4500 });
  ck('by hand: ads must bring 19,088.20 (40,000 - 15,911.80 - 5,000)', f.ads_must_bring === 19088.2 && f.needed.bare === 40000 && f.needed.target === 52000 && f.needed.used === 40000 && f.basis === 'bare' && f.mrr.amount === 15911.8 && f.launch.total === 5000);
  ck('by hand: brought so far 6,000 (source: a mix of real sales and Meta’s number), remaining 13,088.20', f.brought_so_far === 6000 && f.source === 'mixed' && f.remaining_needed === 13088.2);
  ck('by hand: a day of 1,000, projected 18,000, a daily need of 1,090.68, gap 1,088.20', f.pace.daily_rate === 1000 && f.pace.projected_by_month_end === 18000 && f.pace.daily_needed === 1090.68 && near(f.pace.gap, 1088.2) && f.pace.days_left === 12, JSON.stringify(f.pace));
  ck('by hand: BEHIND (18,000 is 94.3% of 19,088.20, under 95%)', f.status === 'behind' && f.label === 'Behind the floor');
  ck('by hand: the return used is 1.56 (7,000 on 4,500, worked with 1.5556), spend needed 8,413.84, more than today’s 642.86 a day by about 699.55', f.return_used === 1.56 && near(f.spend_needed.amount, 8413.84, 0.02) && f.spend_needed.run_rate_per_day === 642.86 && near(f.spend_needed.extra, 699.55, 0.05) && f.spend_needed.closes === true, JSON.stringify(f.spend_needed));
  ck('the headline is the plain sentence: behind by about $1,088, about $700 more ad spend at today’s return would close it', f.headline === 'Behind the floor by about $1,088: about $700 more ad spend at today’s return would close it.', f.headline);
  ck('the wording of the gap line says “still has to come from ad performance”', /about \$19,088 still has to come from ad performance/.test(f.reasons[0]) && /nothing is raised or turned off because of the floor/.test(f.reasons.join(' ')), f.reasons.join(' | '));
  same(f, x, 'designed month');
  ck('the floor never touches a rule: it says so, and carries no setting that changes a line', /never changes the 1\.2× turn-off line or the 1\.5× raise line/.test(f.caveats.join(' ')) && !('shape' in f) && !('posture' in f));
}
ck('the target basis asks for 52,000: ads must bring 31,088.20', floor({ basis: 'target' }).ads_must_bring === 31088.2 && floor({ basis: 'target' }).needed.used === 52000 && floor({ basis: 'target' }).basis === 'target');
ck('any other basis falls back to the bare minimum', floor({ basis: 'whatever' }).needed.used === 40000);
{ // thresholds around 0.95 and 1.10, and the plain cases
  const must = 19088.2;
  const at = ratio => { const rate = ((must * ratio) - 6000) / 12, rev = Math.round(rate * 7 * 100); return floor({ ads: adsOf({ last7: { revenue_cents: rev, spend_cents: 450000, days_with_spend: 7, source: 'meta' } }) }); };
  ck('94% of what is needed: behind', at(0.94).status === 'behind');
  ck('95% exactly: on pace', at(0.951).status === 'on_pace');
  ck('109%: on pace', at(1.09).status === 'on_pace');
  ck('110% or more: ahead', at(1.101).status === 'ahead');
  ck('on pace says so in one sentence, ahead says nothing changes', /^On pace:/.test(at(1.0).headline) && /Nothing changes\.$/.test(at(1.2).headline), `${at(1.0).headline} / ${at(1.2).headline}`);
  const rev = 920000;   // $9,200 in 7 days: rate 1,314.29, projected 6,000 + 15,771.43 = 21,771.43: 114% -> ahead
  same(floor({ ads: adsOf({ last7: { revenue_cents: rev, spend_cents: 450000, days_with_spend: 7, source: 'meta' } }) }), oracle({ needed: 40000, mrr: 15911.8, launch: 5000, mtd: 6000, last7rev: 9200, last7spend: 4500 }), 'ahead');
}
{ // the month already covered, or the ads already brought it
  const covered = floor({ fc: { break_even: { operating: 20000, full: 30000 } } });
  ck('subscriptions and launches already cover the month: ads must bring 0, ahead, and it says why', covered.ads_must_bring === 0 && covered.status === 'ahead' && /already cover the month/.test(covered.headline) && covered.spend_needed.amount === 0, covered.headline);
  same(covered, oracle({ needed: 20000, mrr: 15911.8, launch: 5000, mtd: 6000, last7rev: 7000, last7spend: 4500 }), 'covered');
  const done = floor({ ads: adsOf({ mtd: { revenue_cents: 2100000, spend_cents: 900000, source: 'real_sales', days_with_spend: 18 } }) });
  ck('the ads already brought more than is needed (21,000 of 19,088.20): ahead, nothing remaining, no more spend needed', done.status === 'ahead' && done.remaining_needed === 0 && done.spend_needed.amount === 0 && done.spend_needed.closes === true && /already brought/.test(done.reasons.join(' ')) && /^Ahead of the floor/.test(done.headline), done.headline);
  ck('and its source is as the ads said: real sales', done.source === 'real_sales');
}
{ // the return under the 1.2 line
  const low = floor({ ads: adsOf({ last7: { revenue_cents: 500000, spend_cents: 450000, days_with_spend: 7, source: 'meta' } }) });
  ck('a return of 1.11 (5,000 on 4,500) is under the 1.2 line: behind, and spending more “would not close the gap”', low.return_used === 1.11 && low.status === 'behind' && low.spend_needed.closes === false && low.spend_needed.amount === null && /At the current return \(1\.11×, under the 1\.2× line\) spending more would not close the gap/.test(low.spend_needed.message) && /spending more would not close the gap/.test(low.headline), low.headline);
  ck('exactly 1.2 closes it (the line is “1.2 or above”)', floor({ ads: adsOf({ last7: { revenue_cents: 540000, spend_cents: 450000, days_with_spend: 7, source: 'meta' } }) }).spend_needed.closes === true);
  const none = floor({ ads: adsOf({ last7: { revenue_cents: 0, spend_cents: 0, days_with_spend: 0, source: 'none' } }) });
  ck('no ad spending at all in 7 days: behind (nothing is coming), no return to work out, said plainly', none.status === 'behind' && none.return_used === null && none.spend_needed.amount === null && /no ad spending in the last 7 days/.test(none.spend_needed.message), JSON.stringify(none.spend_needed));
}
{ // not enough to say
  const few = floor({ ads: adsOf({ last7: { revenue_cents: 700000, spend_cents: 450000, days_with_spend: 2, source: 'meta' } }) });
  ck('spending on only 2 of the last 7 days: not enough to say, with the reason, and ads must bring is still shown', few.status === 'not_enough_data' && few.label === 'Not enough to say' && /only 2 of the last 7 days/.test(few.headline) && few.ads_must_bring === 19088.2);
  const down = floor({ ads: { ok: false, reason: 'Ops couldn’t read the ads from Meta just now, so there is no ad pace to go on.' } });
  ck('Meta not readable: not enough to say, the plain reason, and what the ads must bring is still worked out', down.status === 'not_enough_data' && /couldn’t read the ads from Meta/.test(down.headline) && down.ads_must_bring === 19088.2 && down.brought_so_far === null && down.pace === null && down.spend_needed === null);
  const nosub = floor({ subs: subscriptionsFrom(null) });
  ck('Subscriptions tab unreadable: not enough to say (never a guess of zero), ads must bring unknown', nosub.status === 'not_enough_data' && nosub.ads_must_bring === null && /Subscriptions tab/.test(nosub.headline) && nosub.mrr.amount === null);
  ck('the last day of the month: no days left, the projection is just what came in, and it says so when behind', (f => f.pace.days_left === 0 && f.pace.projected_by_month_end === 6000 && f.status === 'behind' && f.pace.daily_needed === null && /last day of the month/.test(f.reasons.join(' ')))(floor({ fc: { days_left: 0 } })));
}
ck('a month that is not the current one has no floor (null)', floorFrom({ forecast: fc({ phase: 'future' }), subs, tagged: [], ads: adsOf() }) === null && floorFrom({ forecast: fc({ phase: 'past' }), subs, tagged: [], ads: adsOf() }) === null);

// ---- what the Ads role may see: no cost, pay, MRR or break-even number anywhere
{
  const v = adsViewOf(floor()), text = JSON.stringify(v);
  ck('the Ads view has the status, what ads must bring, what they brought and what more spending takes', v.status === 'behind' && v.ads_must_bring === 19088.2 && v.brought_so_far === 6000 && v.spend_needed.return_used === 1.56 && v.spend_needed.closes === true && v.pace.gap === 1088.2);
  ck('and none of the cost side: no needed, bare, target, mrr, launch, basis, reasons, caveats', !/needed"|"bare"|"target"|"mrr"|"launch"|"basis"|"reasons"|"caveats"|15911|40000|52000|5000/.test(text) || (!/"needed"|"mrr"|"launch"|"basis"|"reasons"|"caveats"/.test(text) && !/15911|40000|52000/.test(text)), text.slice(0, 300));
  ck('the Ads view of a floor that is null is null', adsViewOf(null) === null);
}
// ---- the alert (Important, once a day) and its words
{
  const v = adsViewOf(floor()), widen = [{ offer: 'Kali winter', adjusted_return: 2, purchases: 31, strength: 'Strong' }, { offer: 'Tantra spring', adjusted_return: 2.6, purchases: 12, strength: 'Good' }];
  const a = floorAlert(v, widen, '2026-11-18');
  ck('behind: one Important alert, keyed to the day (so it can only go once a day), with the gap in numbers', a && a.level === 'important' && a.once === true && a.key === 'floor-behind-2026-11-18' && a.numbers.gap === 1088 && a.numbers.ads_must_bring === 19088 && a.numbers.brought_so_far === 6000 && a.measure === 1088, JSON.stringify(a));
  ck('its words: the headline, what the ads must bring and have brought, and the strongest room to widen with evidence', /Behind the floor by about \$1,088/.test(a.body) && /about \$19,088 this month and have brought \$6,000 so far/.test(a.body) && /Kali winter \(2×? on 31 purchases, strong evidence\)/.test(a.body) && /Tantra spring \(2\.6× on 12 purchases, good evidence\)/.test(a.body), a.body);
  ck('it says nothing changes by itself, and carries no phone number, key or address', /Nothing changes by itself/.test(a.body) && !/\+\d{6,}|@|api.?key|secret/i.test(JSON.stringify({ t: a.title, b: a.body, s: a.short, n: a.numbers })));
  ck('with no opportunities it says so', /No running offer has enough evidence/.test(floorAlert(v, [], '2026-11-18').body));
  ck('not behind: no alert at all (on pace, ahead, not enough to say, no floor)', [floor({ ads: adsOf({ last7: { revenue_cents: 920000, spend_cents: 450000, days_with_spend: 7 } }) }), floor({ ads: { ok: false, reason: 'x' } })].every(f => floorAlert(adsViewOf(f), widen, 'd') === null) && floorAlert(null, widen, 'd') === null);
  ck('the opportunities read as plain text', widenText(widen).join('; ') === 'Kali winter (2× on 31 purchases, strong evidence); Tantra spring (2.6× on 12 purchases, good evidence)', widenText(widen).join('; '));
}
// ---- compute() no longer has a posture, and carries version 2
{
  const out = compute({ month: MONTH, today: TODAY, ledger: led, spend: { ok: false }, expenses: { ok: false }, budget: { ok: false, lines: [], months: [] }, prior: { ok: false, factor: null }, payroll: { ok: false } });
  ck('compute(): version 2, no posture, and the launch lines carry the word the floor matches on', out.version === 2 && !('posture' in out) && Array.isArray(out.revenue.launches));
}
console.log(`floor-math: ${good} ok, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
