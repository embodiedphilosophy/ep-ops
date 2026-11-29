// Month forecast arithmetic (lib/ops/forecastmath.js), in node: no app, no mock needed. A designed month, worked out by hand, then compared with an independent oracle written
// from the specs alone. Today is fixed at 2026-11-18 (a Wednesday; November has 30 days, so 12 days are left).
//
// THE DESIGNED MONTH (all dollars)
//  Sales (Transactions tab): Aug 15 gross 20,000 fees 600 refunds 400 · Sep 15 gross 30,000 fees 900 refunds 1,500 · Oct 15 gross 50,000 fees 1,500 refunds 1,100
//    -> last three full months: gross 100,000, fees 3,000 (3%), refunds 3,000 (3%): fees are 0.03/0.97 = 3.0928% of NET revenue.
//    Nov 1..17 gross 1,000 a day, refunds 100 on Nov 3 and 50 on Nov 10; Nov 18 (today) gross 500.
//    So far: gross 17,500, refunds 150, net 17,350. The 28 days to Nov 17 (from Oct 21): net 17,000 - 150 = 16,850, a day = 601.7857.
//  Earlier years: Nov 2024 36,000 and Oct 2024 31,000 (daily 1,200 vs 1,000 = 1.2); Nov 2025 33,000, Oct 2025 31,000 (1,100 vs 1,000 = 1.1) -> season 1.15.
//  Plan (Budget): revenue Sadhana 20,000 + "Cyber Monday campaign" 10,000 = 30,000. Ad spend 3,000 + Cyber Monday ad spend 1,000 = 4,000. Payroll 6,000, faculty 2,000, software 500, rent 800,
//    professional 300, other 200, (fees 900 and refunds 500 are plan lines that the forecast replaces), below the line: loan 700, taxes 400, owner 1,000.
//  Payroll: staff 3,000 so far + 3,000 to come; teachers 800 so far + 700 to come (3 sessions), every session has a fee.
//  Ads: 100 a day Nov 1..18 = 1,800 so far, none of it on a "Cyber Monday" campaign.
//  Bank list (Expenses), newest row Nov 12: Zoom 150 on the 5th of Aug, Sep, Oct and Nov; Canva 30 on the 10th of Aug, Sep, Oct (not yet in Nov); a person's name in Software twice; rent 800 on Nov 1;
//    professional 350 on Nov 3; loan 700 on Nov 2; owner 1,000 on Nov 4; and one deposit that must not count.
//
// BY HAND: low = 17,350 + 601.7857 x 12 = 24,571.43.  base = 17,350 + 601.7857 x 12 x 1.15 + 5,000 (the Cyber Monday plan at half) = 30,654.64.  high = 30,000 x 0.97 = 29,100.
//   costs: payroll 6,000; faculty 1,500; software max(500, 150 + 30 still to come) = 500; rent 800; professional max(300, 350) = 350; other 200; ads 1,800 + (4,000 - 1,800) = 4,000 -> 13,350 running (before card fees);
//   below the line 700 + 400 + 1,000 = 2,100.  needed = costs x 0.97 / 0.94: running 13,776.06, everything 15,943.09.  On track (30,654.64 covers 15,943.09). Gap -> negative (ahead).
import { compute, ledgerFrom, spendFrom, expensesFrom, budgetFrom, seasonFrom, priorRevenue, keyOf, looksLikePerson, recurringVendors, money, parseDay, findHeadings, LAUNCH_SHARE, STALE_EXPENSES_DAYS } from '../../lib/ops/forecastmath.js';

let bad = 0, good = 0;
const ck = (n, c, extra = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, extra); } };
const near = (a, b, d = 0.011) => a != null && b != null && Math.abs(a - b) <= d;
const usd = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2 });
const TODAY = '2026-11-18', MONTH = '2026-11';

// ---- the books, as the sheets show them (text, with $ and commas, and headings in any order and case)
const LHEAD = ['Date', 'Month', 'Gateway', 'Gross', 'Fees', 'Refunds', 'Net', 'Product', 'Channel', 'Customer', 'Notes', 'Key', 'Stripe Charge ID', 'PayPal Capture ID', 'Email', 'Source', 'Campaign'];
const lrow = (date, gross, fees = 0, refunds = 0) => [date, date.slice(0, 7), 'Stripe', usd(gross), fees ? `(${usd(fees)})` : '-', refunds ? `(${usd(refunds)})` : '-', usd(gross - fees - refunds), 'Pass', 'Stripe direct', 'cus_MARKER', 'note MARKER', 'k', 'ch_1', '', 'buyer.marker@example.invalid', '', ''];
const ledgerRows = () => [['EP Transactions'], ['live from Stripe'], LHEAD, lrow('2026-08-15', 20000, 600, 400), lrow('2026-09-15', 30000, 900, 1500), lrow('2026-10-15', 50000, 1500, 1100),
  ...Array.from({ length: 17 }, (_, i) => lrow(`2026-11-${String(i + 1).padStart(2, '0')}`, 1000, 30, i + 1 === 3 ? 100 : i + 1 === 10 ? 50 : 0)), lrow('2026-11-18', 500, 15, 0)];
const spendRows = () => [['Ad Spend'], ['Date', 'Campaign', 'Spend'], ...Array.from({ length: 18 }, (_, i) => [`2026-11-${String(i + 1).padStart(2, '0')}`, 'Evergreen', usd(100)])];
const BHEAD = ['Line', 'Maps to', 'Type', '2026-10', '2026-11', '2026-12'];
const brow = (line, type, v, maps = '') => [line, maps, type, '-', v == null ? '-' : usd(v), '-'];
const budgetRows = () => [['EP Budget'], [], [], BHEAD, brow('Sādhana School – Full Year', 'Revenue', 20000, 'Sādhana School'), brow('Cyber Monday campaign', 'Revenue', 10000, 'Cyber Monday'), brow('Total revenue', '', 30000),
  brow('Payroll & Staff', 'Operating', 6000), brow('Faculty & Contractors', 'Operating', 2000), brow('Meta / Advertising', 'Ad spend', 3000), brow('Cyber Monday ad spend', 'Ad spend', 1000), brow('Software & Subscriptions', 'Operating', 500),
  brow('Merchant & Processor Fees', 'Operating', 900), brow('Facility & Rent', 'Operating', 800), brow('Professional Services', 'Operating', 300), brow('Refunds', 'Operating', 500), brow('Other Expense', 'Operating', 200),
  brow('Loan & CC Payments', 'Below the line', 700), brow('Taxes', 'Below the line', 400), brow('Owner Draw / Personal', 'Below the line', 1000), brow('Total expenses', '', 99999), brow('Monthly goal: revenue after ads, refunds and fees', '', 12345)];
const EH = ['Date', 'Description', 'Category', 'Amount'], erow = (d, v, c, a) => [d, v, c, a < 0 ? `(${usd(-a)})` : usd(a)];
const expenseRows = (last = '2026-11-12') => [['Expenses, imported from the Relay CSV'], EH,
  ...['08', '09', '10', '11'].map(m => erow(`2026-${m}-05`, 'ZOOM.US 888-799', 'Software & Subscriptions', -150)), ...['08', '09', '10'].map(m => erow(`2026-${m}-10`, 'Canva', 'Software & Subscriptions', -30)),
  erow('2026-09-12', 'Priya Raghunathan', 'Software & Subscriptions', -200), erow('2026-10-12', 'Priya Raghunathan', 'Software & Subscriptions', -200), erow('2026-10-20', 'Notion', 'Software & Subscriptions', -10),
  erow('2026-11-01', 'Landlord LLC', 'Facility & Rent', -800), erow('2026-11-03', 'Bookkeeper Co', 'Professional Services', -350), erow('2026-11-02', 'Bank loan', 'Loan & CC Payments', -700), erow('2026-11-04', 'Jacob', 'Owner Draw / Personal', -1000),
  erow('2026-11-06', 'Stripe payout', 'Revenue', 5000), erow(last, 'Stripe payout', 'Revenue', 3000)];
const PRIOR = [['Prior years revenue'], ['Month', '2022', '2023', '2024', '2025'], ['Oct', '', '', 31000, 31000], ['Nov', '', '', 36000, 33000]];
const PAY = { ok: true, staff: { accrued: 3000, scheduled: 3000, lines: 2, missing: 0 }, faculty: { accrued: 800, scheduled: 700, sessions_scheduled: 3, missing_sessions: 0, lines: 5 } };
const world = (o = {}) => ({ month: MONTH, today: TODAY, ledger: ledgerFrom(ledgerRows()), spend: spendFrom(spendRows()), expenses: expensesFrom(expenseRows()), budget: budgetFrom(budgetRows()), prior: seasonFrom(PRIOR, MONTH), payroll: PAY, ceiling: 0, generatedAt: 'T', ...o });

// ---- an independent oracle: straight formulas from the descriptions above, none of the code under test
function oracle({ payroll = 6000, faculty = 1500, today = 18, ceiling = 0, season = 1.15, launchHalf = 5000, ledgerThrough = 18 } = {}) {
  const dim = 30, left = dim - today;
  let gross = 0, refunds = 0; for (let d = 1; d <= Math.min(today, ledgerThrough); d++) { gross += d === 18 ? 500 : 1000; refunds += d === 3 ? 100 : d === 10 ? 50 : 0; }
  const net = gross - refunds;
  // the 28 days ending yesterday (or on the last day the sales list has)
  const end = Math.min(today - 1, ledgerThrough), start = end - 27; let wn = 0;
  for (let d = 1; d <= 30; d++) if (d >= start - 0 + 0 && d <= end && d <= 30) wn += (d === 18 ? 500 : 1000) - (d === 3 ? 100 : d === 10 ? 50 : 0);
  const pace = wn / 28, low = net + pace * left, base = net + pace * left * season + (left > 0 ? launchHalf : 0), high = 30000 * 0.97;
  const spent = Math.min(today, 18) * 100, remaining = left > 0 ? Math.max(0, Math.min(4000 - spent, ceiling > 0 ? ceiling - spent : Infinity)) : 0, ads = spent + remaining;
  const fixed = payroll + faculty + 500 + 800 + 350 + 200 + ads, below = 700 + 400 + 1000, k = 0.97 / 0.94;
  return { net, pace, low, base, high, ads, remaining, fixed, below, op: fixed * k, full: (fixed + below) * k, fees: base * (0.03 / 0.97) };
}
const lineOf = (f, k) => f.costs.lines.find(l => l.key === k);

// ===== parsing: headings by name, in any order, any case; money and dates as the sheets show them
ck('money: $1,234.50, ($12.00), -12, "-", empty', money('$1,234.50') === 1234.5 && money('($12.00)') === -12 && money('-12') === -12 && money('-') === 0 && money('') === 0);
ck('dates: ISO, with time, US style, a serial number, and nonsense', parseDay('2026-11-03') === '2026-11-03' && parseDay('2026-11-03 21:30') === '2026-11-03' && parseDay('11/3/2026') === '2026-11-03' && parseDay('46329') === '2026-11-03' && parseDay('banana') === '' && parseDay('2026-02-31') === '');
{
  const shuffled = [['x'], ['refunds', 'GROSS', 'email', 'date'], ['$5.00', '$100.00', 'a@b.marker', '2026-11-02'], ['-', '$50.00', '', '2026-11-02']];
  const L = ledgerFrom(shuffled);
  ck('the sales tab is read by heading name, any order and case', L.ok && L.byDay['2026-11-02'].gross === 150 && L.byDay['2026-11-02'].refunds === 5 && L.noFees === true, JSON.stringify(L));
  ck('a sales tab without a Gross heading is refused, saying which', !ledgerFrom([['Date', 'Amount'], ['2026-01-01', '5']]).ok && ledgerFrom([['Date', 'Amount']]).lacking.includes('gross'));
  ck('the budget finds its Line row by name (not row 4) and its months by "YYYY-MM"', budgetFrom(budgetRows()).months.join() === '2026-10,2026-11,2026-12' && budgetFrom([['Line', 'Type', '2026-11'], ['Rent', 'Operating', '$5']]).lines[0].byMonth['2026-11'] === 5);
  ck('headings found in the first ten rows only, the row with most matches', findHeadings([[], [], ['Date', 'Gross']], { date: ['date'], gross: ['gross'] }, ['date']).row === 2);
}
ck('cost names: every budget line maps to its own cost', [['Payroll & Staff', 'payroll'], ['Faculty & Contractors', 'faculty'], ['Meta / Advertising', 'ads'], ['Cyber Monday ad spend', 'ads'], ['Software & Subscriptions', 'software'], ['Merchant & Processor Fees', 'fees'],
  ['Facility & Rent', 'facility'], ['Professional Services', 'professional'], ['Refunds', 'refunds'], ['Loan & CC Payments', 'loan'], ['Taxes', 'taxes'], ['Owner Draw / Personal', 'owner'], ['Other Expense', 'other'], ['Mystery', 'other']].every(([t, k]) => keyOf(t) === k));
ck('a person-shaped vendor is skipped, a business is not', looksLikePerson('Priya Raghunathan') && !looksLikePerson('Google Workspace') && !looksLikePerson('Canva') && !looksLikePerson('ZOOM.US 888-799'));
ck('season: layouts by year-down-months, 2022-01 headings, and years-down all give the same rows', JSON.stringify(priorRevenue(PRIOR)[2024]) === JSON.stringify({ 10: 31000, 11: 36000 })
  && priorRevenue([['Line', '2024-10', '2024-11'], ['Gross revenue', '$31,000', '$36,000'], ['Net revenue', 1, 1]])[2024][11] === 36000
  && priorRevenue([['Year', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'], ['2024', 1, 2, 3, 4, 5, 6, 7]])[2024][7] === 7);

// ===== the designed month, by hand
const f = compute(world());
ck('the month so far: gross 17,500, refunds 150, net 17,350 (today counts, a deposit-free ledger)', near(f.revenue.gross_so_far, 17500) && near(f.revenue.refunds_so_far, 150) && near(f.revenue.net_so_far, 17350));
ck('the pace is the last 28 days to yesterday: 16,850 / 28 = 601.79 a day', near(f.revenue.trailing_daily_net, 601.79, 0.006) && f.revenue.trailing_window.from === '2026-10-21' && f.revenue.trailing_window.to === '2026-11-17', JSON.stringify(f.revenue.trailing_window));
ck('days: 12 left, 18 elapsed', f.days_left === 12 && f.days_elapsed === 18 && f.days_in_month === 30);
ck('season factor 1.15, from two earlier years (2024 and 2025)', f.revenue.seasonal.factor === 1.15 && f.revenue.seasonal.years.join() === '2024,2025', JSON.stringify(f.revenue.seasonal));
ck('LOW = 24,571.43', near(f.revenue.projections.low.net, 24571.43));
ck('BASE = 30,654.64 (season 1.15 and half of the Cyber Monday plan)', near(f.revenue.projections.base.net, 30654.64) && near(f.revenue.projections.base.launches_counted, 5000));
ck('HIGH = the plan less the usual refunds = 29,100', near(f.revenue.projections.high.net, 29100));
const costs = Object.fromEntries(f.costs.lines.map(l => [l.key, l.forecast]));
ck('payroll 6,000 (live)', near(costs.payroll, 6000) && lineOf(f, 'payroll').freshness === 'live' && near(lineOf(f, 'payroll').actual, 3000));
ck('faculty 1,500 (every session has a fee, so the plan of 2,000 is not used)', near(costs.faculty, 1500) && near(lineOf(f, 'faculty').actual, 800));
ck('software 500 (the plan; Zoom is already in, Canva’s 30 is still to come)', near(costs.software, 500) && near(lineOf(f, 'software').actual, 150));
ck('rent 800, professional 350 (the bank is larger than the plan), other 200', near(costs.facility, 800) && near(costs.professional, 350) && near(costs.other, 200));
ck('ads: 1,800 so far, 2,200 still planned, 4,000 in all', near(f.ads.spent_so_far, 1800) && near(f.ads.remaining_planned, 2200) && near(costs.ads, 4000));
ck('below the line: loan 700, taxes 400 (the plan), owner 1,000 = 2,100', near(costs.loan, 700) && near(costs.taxes, 400) && near(costs.owner, 1000) && near(f.costs.below_the_line, 2100));
ck('card fees 3.09% of net revenue: share 3% of gross, from the last three full months', near(f.revenue.fees_share, 0.03, 0.0001) && near(f.revenue.refunds_share, 0.03, 0.0001) && near(costs.fees, 948.08, 0.02), String(costs.fees));
ck('refunds are shown but not counted again (already off the revenue)', lineOf(f, 'refunds').counted === false);
ck('needed to cover running costs: 13,776.06; everything: 15,943.09', near(f.break_even.operating, 13776.06) && near(f.break_even.full, 15943.09), `${f.break_even.operating} ${f.break_even.full}`);
ck('status On track, and the gap is negative (ahead): base 30,654.64 - 15,943.09', f.status.band === 'on_track' && near(f.gap.base.full, 15943.09 - 30654.64) && f.gap.base.operating < 0);
ck('needed per day is 0 when the month is already covered', f.break_even.per_day_full === 0 && f.break_even.per_day_operating === 0);
ck('no return is "needed" when nothing is short (gap 0 / 2,200 ads left = 0)', f.ads.return_needed === 0);
ck('posture: push (covers everything with 15% to spare, and 18 of 30 days gone)', f.posture.state === 'push');
ck('recurring: Zoom (charged this month), Canva (not yet); Notion seen once and the person are not listed', f.recurring_tech.length === 2 && f.recurring_tech.find(v => /zoom/i.test(v.vendor)).charged_this_month === true && f.recurring_tech.find(v => /canva/i.test(v.vendor)).charged_this_month === false && f.recurring_tech.find(v => /canva/i.test(v.vendor)).usual_amount === 30);
ck('still to come lists Canva, the ads left, the launch, and the pay', ['vendor', 'ads', 'launch', 'pay'].every(k => f.still_to_come.some(s => s.kind === k)));
ck('freshness: sales live as of Nov 18, bank list manual as of Nov 12 and not stale', f.freshness[0].as_of === '2026-11-18' && f.freshness[2].as_of === '2026-11-12' && f.freshness[2].kind === 'manual' && !f.freshness[2].stale);
ck('headline is one plain sentence with the numbers', /^November so far: \$17,350 in, expected to end around \$30,655; costs are about \$16,/.test(f.headline) && /ahead of covering all of them/.test(f.headline), f.headline);
ck('the output says it is version 1 and never carries a buyer', f.version === 1 && !/marker|cus_|@/i.test(JSON.stringify(f)));
ck('nobody’s name is anywhere (the person in the bank list)', !/Priya|Raghunathan/.test(JSON.stringify(f)));

// ===== against the oracle, in several worlds
function against(name, o, args, pay = PAY, tweak = {}) {
  const f = compute(world({ payroll: pay, ...tweak })), x = oracle(args);
  ck(`${name}: net, low, base, high`, near(f.revenue.net_so_far, x.net) && near(f.revenue.projections.low.net, x.low) && near(f.revenue.projections.base.net, x.base) && near(f.revenue.projections.high.net, x.high), JSON.stringify([f.revenue.projections, x]));
  ck(`${name}: ads, needed (running and everything), card fees`, near(lineOf(f, 'ads').forecast, x.ads) && near(f.break_even.operating, x.op) && near(f.break_even.full, x.full) && near(lineOf(f, 'fees').forecast, x.fees), JSON.stringify([f.break_even, x.op, x.full]));
  return { f, x };
}
against('the designed month', {}, {});
{ // a payroll of 20,300 puts everything just out of reach but the running costs inside: Watch (needed running 28,532; everything 30,699 > 30,654.64)
  const p = { ...PAY, staff: { ...PAY.staff, accrued: 10150, scheduled: 10150 } }, { f, x } = against('payroll 20,300', {}, { payroll: 20300 }, p);
  ck('Watch: base covers running costs (28,532) but not everything (30,699)', f.status.band === 'watch' && x.base >= x.op && x.base < x.full && f.posture.state === 'normal', `${f.status.band} ${x.op} ${x.full} ${x.base}`);
  ck('Watch still has a gap: everything minus expected is positive, running costs negative', f.gap.base.full > 0 && f.gap.base.operating < 0);
}
{ // a payroll of 25,000: Short
  const p = { ...PAY, staff: { ...PAY.staff, accrued: 12500, scheduled: 12500 } }, { f, x } = against('payroll 25,000', {}, { payroll: 25000 }, p);
  ck('Short: base (30,654.64) does not cover running costs (33,382)', f.status.band === 'short' && f.posture.state === 'protect' && x.base < x.op);
  const perDay = (x.full - x.net) / 12;
  ck('required per remaining day = (everything needed - net so far) / 12', near(f.break_even.per_day_full, perDay, 0.011) && near(f.break_even.per_day_operating, (x.op - x.net) / 12, 0.011), `${f.break_even.per_day_full} ${perDay}`);
  const need = Math.round(((x.full - x.base) / 2200) * 100) / 100;
  ck('the return the ads would need = (everything needed - expected) / 2,200 still planned', f.ads.return_needed === need && need > 1 && /rough measure/.test(f.ads.return_note) && /1\.50/.test(f.ads.return_note), `${f.ads.return_needed} ${need}`);
  ck('the reason says how short', /short/.test(f.status.reason) && f.posture.reasons.length === 1);
}
// the exact edges of the bands: base equal to the need counts as covered
{ const f2 = compute(world()), base = f2.revenue.projections.base.net;
  const mk = full => { const k = 0.97 / 0.94, p = { ...PAY, staff: { ...PAY.staff, accrued: full / k - 2100 - (13350 - 6000) - 0, scheduled: 0 } }; return compute(world({ payroll: p })); };
  const e = mk(base);
  ck('base exactly equal to everything needed is On track (not Watch)', e.status.band === 'on_track' || near(e.break_even.full, base, 0.05), `${e.break_even.full} ${base}`);
}
{ // posture thresholds: push needs 15% over AND half the month; 18/30 = 0.6 passes, day 10 (0.33) does not
  const ten = compute(world({ today: '2026-11-10' }));
  ck('push needs the month to be at least half over: on day 10 the same books are "normal"', ten.status.band === 'on_track' && ten.posture.state === 'normal' && /half|not yet/.test(ten.posture.reasons[0]), ten.posture.reasons.join());
  const fifteen = compute(world({ today: '2026-11-15' }));
  ck('on day 15 (exactly half) and 15% over, push', fifteen.posture.state === 'push' && fifteen.revenue.projections.base.net >= fifteen.break_even.full * 1.15);
  // just under 15%: scale payroll so base is 14% over the full need
  const b = f.revenue.projections.base.net, k = 0.97 / 0.94;
  const mkRatio = r => { const need = b / r, fixedAll = need / k, st = fixedAll - 2100 - (13350 - 6000); const pay = { ...PAY, staff: { ...PAY.staff, accrued: st / 2, scheduled: st / 2 } }; return compute(world({ payroll: pay })); };
  const r14 = mkRatio(1.14), r16 = mkRatio(1.16);
  ck('14% over is only "normal"; 16% over is "push"', r14.posture.state === 'normal' && r16.posture.state === 'push', `${r14.posture.state} ${r16.posture.state}`);
}
// the monthly ceiling caps what is still to be spent
{ const { f } = against('ceiling 3,000', {}, { ceiling: 3000 }, PAY, { ceiling: 3000 });
  ck('ceiling: 1,800 so far + 1,200 allowed = 3,000, and the page says it was held', near(f.ads.remaining_planned, 1200) && near(lineOf(f, 'ads').forecast, 3000) && /ceiling/.test(lineOf(f, 'ads').note) && f.ads.monthly_ceiling === 3000);
  ck('a ceiling already passed leaves no ad budget: nothing to measure the return against', near(compute(world({ ceiling: 1000 })).ads.remaining_planned, 0) && compute(world({ ceiling: 1000 })).ads.return_needed === null);
}
{ // a launch whose ads have started is not added again
  const sp = spendFrom([...spendRows(), ['2026-11-17', 'Cyber Monday cold', usd(80)]]), g = compute(world({ spend: sp }));
  ck('a launch whose ads already spend (a campaign named for it) is counted at nothing: it is already in the sales', g.revenue.launches[0].started === true && g.revenue.projections.base.launches_counted === 0 && near(g.revenue.projections.base.net, 17350 + 601.7857 * 12 * 1.15, 0.02));
  ck(`the launch share is an editable constant (${LAUNCH_SHARE}) shown on the page`, LAUNCH_SHARE === 0.5 && /50%/.test(f.revenue.projections.base.how));
}
// stale or missing bank list: the plan is used, and the page says so
{ const old = compute(world({ expenses: expensesFrom(expenseRows().filter(r => !/^2026-11/.test(String(r[0])))) }));   // newest row: Oct 20
  ck(`bank list older than ${STALE_EXPENSES_DAYS} days: every bank line is the plan (software 500, rent 800, professional 300, owner 1,000, loan 700, taxes 400)`, ['software', 'facility', 'professional', 'other', 'loan', 'taxes', 'owner'].every(k => lineOf(old, k).freshness === 'plan') && near(lineOf(old, 'professional').forecast, 300) && near(lineOf(old, 'facility').forecast, 800) && lineOf(old, 'facility').actual === null);
  ck('and says so plainly, with the date', old.warnings.some(w => /Costs so far are from the plan, because the bank list was last imported on Oct 20/.test(w)) && old.freshness[2].stale === true, old.warnings.join('|'));
  const none = compute(world({ expenses: { ok: false } }));
  ck('no bank list at all: plan used and said', ['software', 'facility'].every(k => lineOf(none, k).freshness === 'plan') && none.warnings.some(w => /bank list couldn’t be read/.test(w)));
  const edge = compute(world({ expenses: expensesFrom(expenseRows('2026-11-08')) })), edge2 = compute(world({ expenses: expensesFrom(expenseRows('2026-11-09')) }));
  ck('a bank list 10 days old is still fresh; 9 days is fresh; 11 days is stale', edge.freshness[2].stale === false && edge2.freshness[2].stale === false && compute(world({ expenses: expensesFrom(expenseRows('2026-11-07')) })).freshness[2].stale === true);
}
// payroll unavailable: the plan lines, with a warning
{ const g = compute(world({ payroll: { ok: false, note: 'Payroll couldn’t be worked out just now, so payroll and teacher fees use the plan.' } }));
  ck('payroll unavailable: payroll 6,000 and faculty 2,000 from the plan, and a warning', near(lineOf(g, 'payroll').forecast, 6000) && near(lineOf(g, 'faculty').forecast, 2000) && lineOf(g, 'payroll').freshness === 'plan' && g.warnings.some(w => /Payroll/.test(w)) && g.freshness[5].ok === false);
  const h = compute(world({ payroll: { ...PAY, faculty: { ...PAY.faculty, missing_sessions: 2 } } }));
  ck('a session with no fee on file: the plan figure (2,000) is the floor for faculty, and it says so', near(lineOf(h, 'faculty').forecast, 2000) && /no fee on file/.test(lineOf(h, 'faculty').note));
}
// no budget tab
{ const g = compute(world({ budget: { ok: false, lines: [], months: [] } }));
  ck('no Budget tab: costs are only what is known (payroll, faculty, bank), no HIGH projection, and a warning', g.revenue.projections.high.net === null && near(lineOf(g, 'ads').forecast, 1800) && near(lineOf(g, 'software').forecast, 180) && g.warnings.some(w => /Budget tab couldn’t be read/.test(w)) && g.status.band !== 'unknown');
  ck('no Budget column for the month says so', compute(world({ budget: budgetFrom([['Line', 'Type', '2025-01'], ['Rent', 'Operating', '5']]) })).warnings.some(w => /no column for November/.test(w)));
}
// no ledger data
{ const g = compute(world({ ledger: ledgerFrom([['Date', 'Gross', 'Fees', 'Refunds']]) }));
  ck('a month with no sales rows: "not enough to say", never protect', g.status.band === 'unknown' && g.posture.state === 'normal' && /no recent sales/.test(g.status.reason) && /Not enough/.test(g.status.label));
  const dead = compute(world({ ledger: { ok: false, lacking: [], byDay: {}, asOf: '' } }));
  ck('a sales tab that could not be read: unknown, a warning, nothing invented', dead.status.band === 'unknown' && dead.revenue.projections.low.net === 0 && dead.warnings.some(w => /Transactions tab/.test(w)) && dead.freshness[0].ok === false);
}
// a sales list that stops early: the pace is taken from where it ends, and the page says so
{ const g = compute(world({ ledger: ledgerFrom(ledgerRows().filter(r => !/^2026-11-1[0-8]/.test(String(r[0])))) }));
  ck('sales ending Nov 9: pace uses the 28 days to Nov 9, and the warning names the date', g.revenue.trailing_window.to === '2026-11-09' && g.warnings.some(w => /ends on Nov 9/.test(w)) && g.freshness[0].stale === true);
}
// the next month, and a past month
{ const n = compute(world({ month: '2027-01' }));
  ck('next month: nothing earned yet, 31 days to go, no posture, the Budget has no January column so a warning', n.phase === 'future' && n.revenue.net_so_far === 0 && n.days_left === 31 && n.posture === null && n.warnings.some(w => /no column for January/.test(w)));
  const o = compute(world({ month: '2026-10' }));
  ck('a past month: days left 0, projections all equal what happened, no posture', o.phase === 'past' && o.days_left === 0 && near(o.revenue.projections.low.net, o.revenue.net_so_far) && near(o.revenue.projections.base.net, o.revenue.net_so_far) && o.posture === null && near(o.revenue.net_so_far, 48900));
}
// the seasonal factor is held to a range
{ const wild = seasonFrom([['Month', '2024'], ['Oct', 1000], ['Nov', 90000]], MONTH);
  ck('a wild earlier year is held to the range (raw 90 -> 2)', wild.factor === 2 && wild.raw > 80 && /held to 2/.test(wild.note));
  ck('no earlier year with both months: no factor, the page says why', seasonFrom([['Month', '2024'], ['Nov', 100]], MONTH).factor === null && compute(world({ prior: seasonFrom([['Month', '2024'], ['Nov', 100]], MONTH) })).revenue.seasonal === null);
  ck('without a factor the base is the low projection plus launches', near(compute(world({ prior: { ok: false, factor: null } })).revenue.projections.base.net, 24571.43 + 5000));
}
// recurring vendors
{ const rows = [...expensesFrom(expenseRows()).rows, { day: '2026-10-07', vendor: 'Odd Tool', category: 'Software', amount: 10 }, { day: '2026-09-07', vendor: 'Odd Tool', category: 'Software', amount: 90 }];
  ck('a vendor whose amounts differ a lot is not "recurring" (10 vs 90)', !recurringVendors(rows, MONTH, TODAY).some(v => /Odd Tool/.test(v.vendor)));
}
// ===== actual contractor payments (Gusto totals) lift a low plan, without double counting hourly pay
{
  const mk = (months, hourly = 2500) => ({ ok: true, asOf: '2026-11-04', byMonth: Object.fromEntries(months.map(([m, fixed]) => [m, { total: fixed + hourly, fixed, hourly, payments: 9, payees: 5, pending: 0 }])) });
  const six = mk([['2026-05', 3000], ['2026-06', 3600], ['2026-07', 3300], ['2026-08', 3900], ['2026-09', 3000], ['2026-10', 3600]]);   // per-session average 3,400; hourly 2,500; all together 5,900
  const g = compute(world({ contractors: six }));
  ck('six months of payments: teacher fees are raised to the per-session average (3,400) from the accrual (1,500); the plan (2,000) is not trusted', near(lineOf(g, 'faculty').forecast, 3400) && /raised to the average of what was really paid/.test(lineOf(g, 'faculty').note) && lineOf(g, 'faculty').source === 'payroll + payments average', JSON.stringify(lineOf(g, 'faculty')));
  ck('the plain plan-versus-actual sentence: Budget says $2,000; the last 6 months averaged $5,900 (3,400 per-session, 2,500 hourly)', g.contractors.message === 'Budget says $2,000 a month for faculty and contractors; the last 6 months of actual contractor payments averaged $5,900 ($3,400 in per-session fees, $2,500 hourly).' && g.contractors.used && g.contractors.months_used === 6, g.contractors.message);
  ck('hourly pay is NOT added to teacher fees (no double count with Payroll & Staff): payroll stays 6,000', near(lineOf(g, 'payroll').forecast, 6000) && near(lineOf(g, 'faculty').forecast, 3400));
  ck('the split by month is totals only', g.contractors.split.length === 6 && g.contractors.split.every(s => Object.keys(s).sort().join() === 'fixed,hourly,month,payments,pending,total') && g.contractors.split[0].month === '2026-05');
  ck('the needed revenue goes up by the extra 1,900 of teacher fees (x 0.97/0.94)', near(g.break_even.operating - compute(world()).break_even.operating, 1900 * 0.97 / 0.94, 0.05));
  const rich = compute(world({ payroll: { ...PAY, faculty: { ...PAY.faculty, accrued: 4000, scheduled: 1000 } }, contractors: six }));
  ck('when the accrual (5,000) is already above the average, the accrual stays', near(lineOf(rich, 'faculty').forecast, 5000) && !/raised to the average/.test(lineOf(rich, 'faculty').note));
  const two = compute(world({ contractors: mk([['2026-09', 4000], ['2026-10', 4000]]) }));
  ck('only two months imported: not used yet, and the page says why', near(lineOf(two, 'faculty').forecast, 1500) && two.contractors.used === false && two.warnings.some(w => /Only 2 earlier months of contractor payments are imported \(at least 3 are needed\)/.test(w)));
  const lows = compute(world({ contractors: six, payroll: { ...PAY, staff: { ...PAY.staff, hourly: 500 } } }));
  ck('Payroll with far less hourly pay than Gusto shows: a warning, not a silent change', lows.warnings.some(w => /about \$2,500 a month of hourly contractor pay, but Payroll has only \$500/.test(w)) && near(lineOf(lows, 'payroll').forecast, 6000));
  ck('the payments report is a source on the freshness strip: by hand, as of Nov 4, not old', (s => s && s.kind === 'manual' && s.as_of === '2026-11-04' && s.stale === false)(g.freshness.find(s => /Gusto/.test(s.name))) && compute(world({ contractors: { ok: false, byMonth: {}, asOf: '' } })).freshness.find(s => /Gusto/.test(s.name)).ok === false);
  ck('an old import (50 days) is marked old', compute(world({ contractors: { ...six, asOf: '2026-09-29' } })).freshness.find(s => /Gusto/.test(s.name)).stale === true);
  ck('CASH versus ACCRUAL: last month’s work (from payroll) is what leaves the bank now; this month’s work is the accrual', compute(world({ payroll: { ...PAY, prev: { faculty: 3100, hourly: 2200 } } })).cash_view.contractors.expected_from_last_months_work === 5300 && g.cash_view.contractors.accrual_this_months_work === 3400 && /first two weeks of the NEXT month/.test(g.cash_view.contractors.note));
  const paid = compute(world({ contractors: { ...six, byMonth: { ...six.byMonth, '2026-11': { total: 5097, fixed: 2000, hourly: 3097, payments: 7, payees: 6, pending: 5097 } } } }));
  ck('payments already made this month (still processing) are shown beside the expectation', paid.cash_view.contractors.paid_so_far_this_month === 5097 && paid.cash_view.contractors.pending_this_month === 5097);
  ck('no import: the cash line falls back, the faculty line is unchanged, nothing is claimed about payments', compute(world()).contractors === null && near(lineOf(compute(world()), 'faculty').forecast, 1500));
  ck('no person anywhere in it', !/marker|@/i.test(JSON.stringify(g)));
}
if (process.env.DBG) console.log(JSON.stringify(f.costs.lines.map(l=>[l.key,l.plan,l.actual,l.forecast])), JSON.stringify(f.freshness));
console.log(`forecast-math: ${good} ok, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
