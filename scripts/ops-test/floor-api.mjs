// The revenue floor at API and page level (needs the app on :3100 started by floor.sh; phase a: jobs live, the Meta switch on at the mock, a mail key, the forecast key; phase c: the database out of use).
// The books are built here, relative to today (New York), on the mock Google Sheets (:4555): Transactions (a sale of $400 a day, plus two email sales of a launch tagged kit | cyber-week-2026), Budget (a
// Cyber Monday launch plan of $10,000), Ad Spend, Expenses, Subscriptions (last month $15,000, this month so far $4,000) and Payroll People. The ads are the Meta mock's "outside" world (the same numbers
// every day) and Kit's purchases for the real sales. An independent oracle (plain loops, none of the app's code) works out every floor figure from the same rows.
//   BY HAND for the Meta world: the five sales campaigns spend 76 + 70 + 40 + 50 + 20 = $256 a day and Meta says they bring 90.2 + 95 + 60 + 100 + 10 = $355.20 a day (return 1.3875); the sign-up, traffic and awareness
//   campaigns are left out. This month so far is D days (D = today's day of the month), the last 7 full days are 7. With Kit's real sales of $50 a day for the campaign tagged "cw" (OC_SALES, Meta says 90.20 a day)
//   that campaign counts $50 and the other four $265, a day. Nothing real is contacted; the Meta mock must see no write.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PHASE = process.argv[2] || 'a', B = 'http://localhost:3100', MOCK = 'http://localhost:4555', META = 'http://localhost:4556';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = email => execFileSync('node', [path.join(here, 'cookie.mjs'), email]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const CRON = process.env.CRON_SECRET || 'mock-cron-secret', KEY = 'mock-forecast-key-not-real';
let bad = 0, good = 0;
const ck = (n, c, x = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, c = DIR, body, headers = {}) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { ...(c ? { Cookie: `ep_ops=${c}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }); const text = (await r.text()).replace(/<!-- -->/g, ''); let j = {}; try { j = JSON.parse(text); } catch { /* a page */ } return { status: r.status, j, text, headers: r.headers }; };
const get = (u, c, h) => call('GET', u, c, undefined, h), post = (u, b, c) => call('POST', u, c, b);
const near = (a, b, d = 0.06) => a != null && b != null && Math.abs(a - b) <= d;
const setTabs = tabs => fetch(`${MOCK}/__tabs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabs }) });
const resetTabs = () => fetch(`${MOCK}/__tabs?reset=1`);
const fc = (c = DIR, extra = '') => get(`/api/ops/forecast?fresh=1${extra}`, c);
const fl = async (c = DIR, fresh = true) => get(`/api/ops/ads-floor${fresh && c === DIR ? '?fresh=1' : ''}`, c);
const metaLog = async () => (await fetch(`${META}/__log`)).json(), metaWrites = async () => (await metaLog()).requests.filter(r => r.write).length;
const mails = async () => ((await (await fetch(`${MOCK}/resend/__log`)).json()).sent || []);
const appLog = () => { try { return fs.readFileSync(path.join(here, 'out/next.log'), 'utf8'); } catch { return ''; } };
async function changeLog() { const r = await fetch(`${MOCK}/v4/spreadsheets/mock-sheet/values/${encodeURIComponent("'Change Log'!A1:G500")}`); return r.status === 200 ? JSON.stringify((await r.json()).values || []) : ''; }

// ---- today (New York), and the calendar by hand
const T = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), M = T.slice(0, 7), D = +T.slice(8);
const pad = n => String(n).padStart(2, '0');
const addD = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const addM = (m, n) => { const t = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
const dimOf = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const DIM = dimOf(M), LEFT = DIM - D, PREV = addM(M, -1), PREV2 = addM(M, -2);
const usd = n => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const MARK = /marker|raghunathan|sal one|sal two|priya|buyer\.marker/i, PHONE = /\+\d[\d ()-]{8,}/;

// ---- the books
const ledger = Array.from({ length: 41 }, (_, i) => addD(T, i - 40)).map((day, i) => ({ day, gross: 400, fees: 12, refunds: i % 5 === 0 ? 8 : 0 }));
const EMAIL = [[addD(T, -3), 1200], [addD(T, -2), 800]];   // email sales of the launch: kit | cyber-week-2026
const LH = ['Date', 'Month', 'Gateway', 'Gross', 'Fees', 'Refunds', 'Net', 'Product', 'Channel', 'Customer', 'Notes', 'Key', 'Stripe Charge ID', 'PayPal Capture ID', 'Email', 'Source', 'Campaign'];
const txnTab = () => [['EP Transactions'], ['live'], LH, ...ledger.map(l => [l.day, l.day.slice(0, 7), 'Stripe', usd(l.gross), `(${usd(l.fees)})`, l.refunds ? `(${usd(l.refunds)})` : '-', usd(l.gross - l.fees - l.refunds), 'Pass', 'Stripe direct', 'cus_MARKER1', 'note MARKER', 'k', 'ch_x', '', 'buyer.marker@example.invalid', '', '']),
  ...EMAIL.map(([day, g]) => [day, day.slice(0, 7), 'Stripe', usd(g), '-', '-', usd(g), 'Course', 'Stripe direct', 'cus_MARKER2', 'note MARKER', 'k', 'ch_y', '', 'buyer.marker@example.invalid', 'kit', 'cyber-week-2026'])];
const adTab = () => [['Ad Spend by campaign'], ['Date', 'Campaign', 'Spend'], ...ledger.map(l => [l.day, 'Evergreen', usd(50)])];
const PLAN = { sadhana: 20000, cyber: 10000, payroll: 6000, faculty: 2000, ads: 3000, cyberAds: 1000, software: 500, fees: 900, facility: 800, professional: 300, refunds: 500, other: 200, loan: 700, taxes: 400, owner: 1000 };
const budgetTab = () => { const mm = [PREV, M, addM(M, 1)], row = (l, t, v, maps = '') => [l, maps, t, ...mm.map(m => (m === PREV ? '-' : usd(v)))];
  return [['EP Budget'], [], [], ['Line', 'Maps to', 'Type', ...mm], row('Sādhana School – Full Year', 'Revenue', PLAN.sadhana, 'Sādhana School'), row('Cyber Monday campaign', 'Revenue', PLAN.cyber, 'Cyber Monday'), row('Payroll & Staff', 'Operating', PLAN.payroll), row('Faculty & Contractors', 'Operating', PLAN.faculty),
    row('Meta / Advertising', 'Ad spend', PLAN.ads), row('Cyber Monday ad spend', 'Ad spend', PLAN.cyberAds), row('Software & Subscriptions', 'Operating', PLAN.software), row('Merchant & Processor Fees', 'Operating', PLAN.fees), row('Facility & Rent', 'Operating', PLAN.facility),
    row('Professional Services', 'Operating', PLAN.professional), row('Refunds', 'Operating', PLAN.refunds), row('Other Expense', 'Operating', PLAN.other), row('Loan & CC Payments', 'Below the line', PLAN.loan), row('Taxes', 'Below the line', PLAN.taxes), row('Owner Draw / Personal', 'Below the line', PLAN.owner)]; };
const expTab = () => [['Expenses'], ['Date', 'Description', 'Category', 'Amount'], [`${M}-01`, 'Landlord Marker LLC', 'Facility & Rent', '($800.00)'], [addD(T, -3), 'Stripe payout', 'Revenue', '$5,000.00']];
const SUBS = { [PREV2]: 17000, [PREV]: 15000, [M]: 4000 };
const subsTab = () => [['Subscriptions — recurring revenue by plan (net)'], ['Monthly recurring revenue from the ledger.'], [], ['Month', 'Meditation Pass', 'Wisdom School', 'Total sub rev', 'MoM change'], ...Object.entries(SUBS).map(([m, v]) => [m, '-', usd(v - 100), usd(v), '-'])];
const PEOPLE = ['email', 'name', 'kind', 'rate', 'monthly', 'session_rate', 'sessions', 'recurring', 'only_month', 'pay_via', 'note'];
const peopleTab = pay => [PEOPLE, ['sal.one.marker@example.invalid', 'Sal One Marker', 'salary', '', String(pay), '', '', 'yes', '', 'gusto', '']];
const world = async (o = {}) => { await resetTabs(); await setTabs({ Transactions: txnTab(), 'Ad Spend': adTab(), Budget: budgetTab(), Expenses: expTab(), Subscriptions: subsTab(), 'Payroll People': peopleTab(o.pay ?? 25000), ...(o.tabs || {}) }); };

// ---- the ads: the Meta mock's outside world, and Kit's real sales for the campaign tagged "cw"
const PURCHASE = { OC_SALES: [76, 90.2], OC_UNTAGGED: [70, 95], OC_SHARED: [40, 60], OC_LIFE: [50, 100], OC_PAUSED: [20, 10] };
const inWin = (d, a, b) => d >= a && d <= b;
const L7 = [addD(T, -7), addD(T, -1)];
function adsOracle(realDays = []) {   // realDays: days (each $50 of Kit sales tagged cw)
  const spendDay = Object.values(PURCHASE).reduce((a, [s]) => a + s, 0), revDay = Object.values(PURCHASE).reduce((a, [, r]) => a + r, 0), cwDay = PURCHASE.OC_SALES[1];
  const mtdReal = realDays.filter(d => inWin(d, `${M}-01`, T)).length * 50, l7Real = realDays.filter(d => inWin(d, L7[0], L7[1])).length * 50;
  const real = realDays.length > 0, mtd = (real ? (revDay - cwDay) * D + mtdReal : revDay * D), l7 = (real ? (revDay - cwDay) * 7 + l7Real : revDay * 7);
  return { mtd, mtdSpend: spendDay * D, l7, l7Spend: spendDay * 7, ret: l7 / (spendDay * 7), spendDay, source: real ? 'mixed' : 'meta' };
}
// the floor, from the forecast's own break-even, the tab and the ledger rows above, the ads: the spec again with plain loops
function floorOracle({ f, basis = 'bare', ads }) {
  const used = basis === 'target' ? f.break_even.full : f.break_even.operating, mrr = Math.max(SUBS[PREV], SUBS[M]);
  const actual = EMAIL.filter(([d]) => d >= `${M}-01` && d <= T).reduce((a, [, g]) => a + g, 0), expected = LEFT > 0 ? Math.max(0, 5000 - actual) : 0, launch = actual + expected;
  const must = Math.max(0, used - mrr - launch), remaining = Math.max(0, must - ads.mtd), projected = ads.mtd + (ads.l7 / 7) * LEFT;
  let status; if (must === 0 || remaining === 0) status = 'ahead'; else { const r = projected / must; status = r >= 1.1 ? 'ahead' : r >= 0.95 ? 'on_pace' : 'behind'; }
  const closes = remaining === 0 ? true : ads.ret >= 1.2, amount = remaining === 0 ? 0 : closes ? remaining / ads.ret : null;
  return { used, mrr, actual, expected, launch, must, remaining, projected, gap: Math.max(0, must - projected), status, closes, amount, extra: amount == null ? null : Math.max(0, amount - (ads.l7Spend / 7) * LEFT) };
}
const sameFloor = (tag, g, x, ads) => {
  ck(`${tag}: needed, MRR (last month’s 15,000), launch (email so far + half the plan still expected)`, near(g.needed.used, x.used) && near(g.mrr.amount, x.mrr) && near(g.launch.actual_so_far, x.actual) && near(g.launch.expected, x.expected) && near(g.launch.total, x.launch), JSON.stringify([g.needed, g.mrr.amount, g.launch, x]));
  ck(`${tag}: ads must bring ${x.must.toFixed(2)}, brought so far ${ads.mtd.toFixed(2)} (${ads.source}), remaining ${x.remaining.toFixed(2)}`, near(g.ads_must_bring, x.must) && near(g.brought_so_far, ads.mtd) && g.source === (ads.source === 'meta' ? 'meta' : 'mixed') && near(g.remaining_needed, x.remaining), JSON.stringify([g.ads_must_bring, g.brought_so_far, g.source, g.remaining_needed]));
  ck(`${tag}: the pace (a day ${(ads.l7 / 7).toFixed(2)}, ${LEFT} days left, projected ${x.projected.toFixed(2)}) and the status ${x.status}`, near(g.pace.daily_rate, ads.l7 / 7) && near(g.pace.projected_by_month_end, x.projected) && near(g.pace.gap, x.gap) && g.status === x.status, JSON.stringify([g.pace, g.status, x]));
  ck(`${tag}: the return used is ${ads.ret.toFixed(2)}, and ${x.closes ? `the spend needed is ${x.amount.toFixed(2)} (${x.extra.toFixed(2)} more than today’s pace)` : 'spending more “would not close the gap”'}`, near(g.return_used, ads.ret, 0.006) && (x.closes ? near(g.spend_needed.amount, x.amount, 0.5) && near(g.spend_needed.extra, x.extra, 0.5) : g.spend_needed.closes === false && /would not close the gap/.test(g.spend_needed.message)), JSON.stringify(g.spend_needed));
};

(async () => {
  await fetch(`${META}/__reset`); await fetch(`${META}/__world?name=outside`);
  const w0 = await metaWrites();
  const rb = cookie('rebecka@example.com');
  await world();

  if (PHASE === 'c') {
    // the database is out of use: the floor still reads the sheet and Meta, falls back to the bare minimum and Meta's number, and says why
    const f = (await fc()).j;
    ck('database out: the forecast still answers, version 2, with a floor that falls back to Meta’s number and the bare minimum', f.ok === true && f.version === 2 && f.floor && f.floor.basis === 'bare' && f.floor.source === 'meta', JSON.stringify(f.floor && [f.floor.basis, f.floor.source, f.floor.status]));
    ck('and says in plain words that real sales could not be matched', (f.floor.notes || []).some(n => /campaign list couldn’t be read|Meta’s number is used/.test(n)), JSON.stringify(f.floor.notes));
    const a = (await fl(DIR)).j;
    ck('the ads view still answers for a director and the Ads role', a.floor && (await fl(rb)).status === 200 && (await fl(rb)).j.floor.status === a.floor.status);
    const s = await post('/api/ops/forecast', { action: 'saveFloorBasis', basis: 'target' }, DIR);
    ck('choosing the target fails loudly in words (the setting lives in the database)', s.status === 502 && /Couldn’t save that/.test(s.j.error), JSON.stringify(s.j));
    const r = await get(`/api/ops/ads-rules?key=${CRON}`);
    ck('the morning route takes the outage path and says nothing about the floor (it does nothing automatic)', r.status === 200 && r.j.db === false && !('floor' in r.j));
    ck('nothing was written to Meta', (await metaWrites()) === w0);
    ck('no phone number, key or buyer marker in the app’s log', !PHONE.test(appLog()) && !/mock-ads-token/.test(appLog()) && !/buyer\.marker/.test(appLog()));
    console.log(`floor-api (${PHASE}): ${good} ok, ${bad} FAIL`);
    process.exit(bad ? 1 : 0);
  }

  console.log('-- who sees what');
  const r0 = await fc(), f0 = r0.j;
  ck('the forecast API is version 2 with a floor object and no posture', r0.status === 200 && f0.version === 2 && !('posture' in f0) && f0.floor && f0.phase === 'current');
  const KEYS = ['month', 'basis', 'basis_word', 'needed', 'mrr', 'launch', 'ads_must_bring', 'brought_so_far', 'source', 'pace', 'status', 'label', 'spend_needed', 'return_used', 'return_source', 'headline', 'reasons', 'caveats', 'remaining_needed'];
  ck('the floor has every part of the schema', KEYS.every(k => k in f0.floor) && ['bare', 'target', 'used'].every(k => k in f0.floor.needed) && ['amount', 'from_month', 'so_far_this_month', 'recent', 'note'].every(k => k in f0.floor.mrr) && ['expected', 'actual_so_far', 'total', 'lines'].every(k => k in f0.floor.launch) && ['days_left', 'last7_revenue', 'daily_rate', 'daily_needed', 'projected_by_month_end', 'gap', 'verdict'].every(k => k in f0.floor.pace) && ['amount', 'per_day', 'extra', 'extra_per_day', 'run_rate_per_day', 'return_used', 'closes', 'message'].every(k => k in f0.floor.spend_needed), Object.keys(f0.floor).join());
  ck('the other agents’ key reads the same floor', (await get('/api/ops/forecast', null, { Authorization: `Bearer ${KEY}` })).j.floor?.needed.used === f0.floor.needed.used);
  ck('Rebecka (Ads role), Floss and a teacher get 403 from the forecast', (await get('/api/ops/forecast', rb)).status === 403 && (await get('/api/ops/forecast', cookie('floss@example.com'))).status === 403 && (await get('/api/ops/forecast', cookie('abha@example.com'))).status === 403);
  for (const [who, email, want] of [['director', null, 200], ['Rebecka (Ads role)', 'rebecka@example.com', 200], ['Floss', 'floss@example.com', 403], ['Irene', 'irene@example.com', 403], ['a teacher', 'abha@example.com', 403], ['Stephanie (Payroll role)', 'stephanie@example.com', 403]]) ck(`${who}: the ads floor view answers ${want}`, (await fl(email ? cookie(email) : DIR, false)).status === want);
  ck('no sign-in: refused', [401, 403].includes((await get('/api/ops/ads-floor', null)).status));
  { const v = (await fl(rb)).j.floor, t = JSON.stringify(v);
    ck('the Ads role’s view has the status, what the ads must bring, what they brought and what more spending takes', ['status', 'label', 'headline', 'ads_must_bring', 'brought_so_far', 'source', 'pace', 'spend_needed'].every(k => k in v) && v.month === M);
    ck('and no cost, pay, subscription, launch or break-even figure and no reasons or caveats', !/"needed"|"mrr"|"launch"|"basis"|"reasons"|"caveats"|"costs"|payroll/i.test(t) && !t.includes(String(f0.break_even.operating)) && !t.includes('15000') && !t.includes('15,000'), t.slice(0, 300)); }
  ck('the Forecast page is for directors only: Rebecka does not get it', !/id="floor"/.test((await get('/ops/business?view=forecast', rb)).text));
  { const pg = (await get('/ops/business?view=forecast&fresh=1')).text;
    ck('the director’s page opens with the floor card (needed, MRR, launches, ads must bring, brought so far, pace, spend needed)', /id="floor"/.test(pg) && ['The floor', 'Needed (bare minimum)', 'Covered by subscriptions (MRR)', 'Covered by launches', 'The ads must bring', 'Brought so far', 'Spend needed at today’s return', 'What the floor asks for'].every(t => pg.includes(t)), ''); }

  console.log('-- the figures against the oracle (Meta’s numbers only: nothing is tagged yet)');
  { const ads = adsOracle(), x = floorOracle({ f: f0, ads }), g = f0.floor;
    sameFloor('Meta only', g, x, ads);
    ck('Meta only: the source is Meta’s number and the page says so', g.source === 'meta' && /Meta’s number/.test(g.return_source) && /Meta’s number/.test((await get('/ops/business?view=forecast&fresh=1')).text.replace(/&#x27;/g, '’')));
    ck('the headline for a month behind is the plain sentence with the gap and the spend that would close it', x.status !== 'behind' || new RegExp(`^Behind the floor by about \\$[\\d,]+: about \\$[\\d,]+ more ad spend at today’s return would close it\\.$`).test(g.headline), g.headline);
    ck('this designed month is behind (so the rest of the test has something to say)', g.status === 'behind', `${g.status} ${JSON.stringify(x)}`);
    const nx = (await fc(DIR, `&month=${addM(M, 1)}`)).j; ck('next month has no floor (it is for the month that is running)', nx.floor === null);
    ck('nothing was written to Meta by any of it', (await metaWrites()) === w0);
  }

  console.log('-- what the floor asks for: the bare minimum, or the target');
  { const sset = b => post('/api/ops/forecast', b, DIR);
    ck('a director chooses the target; it is saved and logged with who and from → to', (await sset({ action: 'saveFloorBasis', basis: 'target' })).j.changed === true && /The revenue floor/.test(await changeLog()) && /bare minimum/.test(await changeLog()));
    const t = (await fc()).j.floor, ads = adsOracle(), x = floorOracle({ f: f0, basis: 'target', ads });
    ck('the floor now asks for the target: needed is the full break-even and ads must bring more', t.basis === 'target' && near(t.needed.used, f0.break_even.full) && t.ads_must_bring >= f0.floor.ads_must_bring && near(t.ads_must_bring, x.must), `${t.needed.used} ${t.ads_must_bring} ${x.must}`);
    ck('Rebecka and Floss can not change it; a silly value is refused in words; the agents’ key can not', (await post('/api/ops/forecast', { action: 'saveFloorBasis', basis: 'bare' }, rb)).status === 403 && (await post('/api/ops/forecast', { action: 'saveFloorBasis', basis: 'bare' }, cookie('floss@example.com'))).status === 403 && /bare minimum or the target/.test((await sset({ action: 'saveFloorBasis', basis: 'lots' })).j.error) && (await call('POST', '/api/ops/forecast', null, { action: 'saveFloorBasis', basis: 'bare' }, { Authorization: `Bearer ${KEY}` })).status === 401);
    ck('choosing the same again changes nothing', (await sset({ action: 'saveFloorBasis', basis: 'target' })).j.changed === false);
    await sset({ action: 'saveFloorBasis', basis: 'bare' });
    ck('and back to the bare minimum', (await fc()).j.floor.basis === 'bare'); }

  console.log('-- real sales for one campaign, Meta’s number for the others (never both for one campaign)');
  { await fetch(`${MOCK}/__sales?reset=1`);
    const aj = async b => (await post('/api/ops/ads-adoption', b, DIR));
    ck('adopt the sales campaign in Recommend only and give it the tag cw', (await aj({ action: 'setMode', id: 'OC_SALES', mode: 'recommend' })).status === 200 && (await aj({ action: 'saveTag', id: 'OC_SALES', tag: 'cw' })).j.tag === 'cw');
    const realDays = Array.from({ length: 25 }, (_, i) => addD(T, -(i + 1)));
    for (const d of realDays) await fetch(`${MOCK}/__sales?add=kit&utm=cw&count=1&cents=5000&day=${d}`);
    const g = (await fc()).j.floor, ads = adsOracle(realDays), x = floorOracle({ f: f0, ads });
    sameFloor('mixed', g, x, ads);
    ck('the source says so: real sales for the matched campaign, Meta’s number for the rest', g.source === 'mixed' && /real sales/.test(g.return_source) && /Meta/.test(g.return_source) && /real sales where a campaign could be matched/.test((await get('/ops/business?view=forecast&fresh=1')).text), g.return_source);
    ck('the ad revenue is lower than Meta alone would say (real sales only ever lower a judgement here)', g.brought_so_far < adsOracle().mtd);
  }

  console.log('-- the return under 1.2: spending more would not close the gap');
  { await fetch(`${MOCK}/__sales?reset=1`);
    const realDays = Array.from({ length: 25 }, (_, i) => addD(T, -(i + 1)));
    for (const d of realDays) await fetch(`${MOCK}/__sales?add=kit&utm=cw&count=1&cents=500&day=${d}`);   // $5 a day: the campaign’s real return collapses
    const g = (await fc()).j.floor, spendDay = 256, revDay = 265 + 5, ret = revDay / spendDay;
    ck(`the last 7 days return ${ret.toFixed(2)}× (265 + 5 on 256) is under the 1.2 line: the plain message and no spend figure`, near(g.return_used, ret, 0.006) && ret < 1.2 && g.spend_needed.closes === false && g.spend_needed.amount === null && /At the current return \(1\.05×, under the 1\.2× line\) spending more would not close the gap/.test(g.spend_needed.message), JSON.stringify(g.spend_needed));
    { const pg = (await get('/ops/business?view=forecast&fresh=1')).text; ck('the card says it on the page', /spending more would not close the gap/.test(pg), (pg.match(/.{120}Spend needed at today.{300}/s) || [pg.slice(0, 200)])[0].replace(/<[^>]+>/g, ' ').slice(0, 400)); }
    await fetch(`${MOCK}/__sales?reset=1`); await post('/api/ops/ads-adoption', { action: 'saveTag', id: 'OC_SALES', tag: '' }, DIR);
  }

  console.log('-- states: covered, Meta down, the Subscriptions tab gone, the sheet down');
  { await world({ pay: 1000 });
    const f = (await fc()).j, g = f.floor, ads = adsOracle(), x = floorOracle({ f, ads });
    ck('subscriptions and launches cover the month: ads must bring 0, “ahead”, and it says why', x.must === 0 && g.ads_must_bring === 0 && g.status === 'ahead' && /already cover the month/.test(g.headline) && g.spend_needed.amount === 0, `${g.status} ${g.ads_must_bring} ${f.break_even.operating}`);
    sameFloor('covered', g, x, ads);
    await fetch(`${META}/__mode?failInsights=1`); await world();
    const d = (await fc()).j, v = (await fl()).j;
    ck('Meta can’t be read: the forecast is still 200, the floor says “not enough to say” with the reason, ads must bring is still worked out', d.ok && d.floor.status === 'not_enough_data' && /couldn’t read the ads from Meta/.test(d.floor.headline) && d.floor.brought_so_far === null && d.floor.ads_must_bring > 0, d.floor?.headline);
    ck('the ads view says the same in the same words, and the Autonomy card will show it', v.floor.status === 'not_enough_data' && /couldn’t read the ads from Meta/.test(v.floor.headline));
    await fetch(`${META}/__mode?failInsights=0`);
    await world({ tabs: { Subscriptions: null } });
    const n = (await fc()).j.floor;
    ck('the Subscriptions tab is gone: not enough to say (never a guess of zero), with its own sentence, ads must bring unknown', n.status === 'not_enough_data' && n.ads_must_bring === null && /Subscriptions tab/.test(n.headline), n.headline);
    await world({ tabs: { Budget: null, Transactions: null, 'Ad Spend': null, Expenses: null } });
    const down = await fc();
    ck('every book unreadable: the forecast says so (502) and there is no floor to invent', down.status === 502 && down.j.version === 2 && down.j.ok === false && !('floor' in down.j));
    await world(); }

  console.log('-- the morning route: the digest and one Important alert a day');
  { await fetch(`${MOCK}/__sales?reset=1`);
    const noon = new Date(`${T}T17:00:00Z`).toISOString();
    const pre = await get(`/api/ops/ads-rules?dry=1&now=${encodeURIComponent(noon)}&key=${CRON}`);
    ck('a preview says the month is behind and that an alert would go (and sends nothing)', pre.status === 200 && pre.j.floor?.status === 'behind' && pre.j.floor.alerted === true && (await mails()).length === 0, JSON.stringify(pre.j.floor));
    const html = (await get(`/api/ops/ads-rules?dry=1&html=1&now=${encodeURIComponent(noon)}&key=${CRON}`)).text.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/\s+/g, ' ');
    ck('the digest says it plainly: behind, the gap, what ads must bring and have brought, the room to widen, and that nothing changes by itself', /The month is behind the revenue floor/.test(html) && /Behind the floor by about \$[\d,]+/.test(html) && /must bring about \$[\d,]+ this month and have brought \$[\d,]+ so far/.test(html) && /(Strongest room to widen|No running offer has enough evidence)/.test(html) && /Nothing changes by itself/.test(html), html.slice(0, 600));
    ck('and carries no cost, payroll or subscription figure', !/payroll|MRR|15,000|subscription/i.test(html) && !PHONE.test(html));
    const first = await get(`/api/ops/ads-rules?key=${CRON}`), m1 = (await mails()).filter(x => /revenue floor/i.test(x.subject));
    ck('the real morning run raises the alert (Important, once) and a digest goes to the people on the ads list', first.status === 200 && first.j.floor?.status === 'behind', JSON.stringify(first.j.floor));
    const quiet = (h => h >= 22 || h < 7)(+new Intl.DateTimeFormat('en-US', { hour: '2-digit', hour12: false, timeZone: 'America/New_York' }).format(new Date()) % 24);
    ck(quiet ? 'it is quiet hours in New York: the Important alert is held for the morning (no alert email now), the digest still goes' : 'the alert email and the digest email both went, to directors and the Ads role, with the floor in their subject', quiet ? m1.every(x => !/^Ads: The month is behind/.test(x.subject)) : m1.some(x => /^Ads: The month is behind the revenue floor/.test(x.subject)) && m1.some(x => /Ads: the month is behind the revenue floor|Ads (yesterday|this morning)/.test(x.subject)), JSON.stringify(m1.map(x => x.subject)));
    const alertMails = () => mails().then(m => m.filter(x => /^Ads: The month is behind the revenue floor/.test(x.subject)).length), n1 = await alertMails(), second = await get(`/api/ops/ads-rules?key=${CRON}`);
    ck('a second run the same day raises no second alert (once a day)', second.j.floor?.alerted === false && (await alertMails()) === n1, JSON.stringify(second.j.floor));
    ck('the response has no shape and no posture, and nothing was written to Meta', !('shape' in first.j) && !JSON.stringify(first.j).includes('posture') && (await metaWrites()) === w0);
    ck('no phone number, key or buyer marker in any mail', !(await mails()).some(x => PHONE.test(x.html || '') || MARK.test(x.html || '')));
    // ahead: nothing to say, but the digest line says nothing changes
    await world({ pay: 1000 }); await fc();   // read the books again (payroll is kept five minutes)
    const ahead = await get(`/api/ops/ads-rules?dry=1&html=1&now=${encodeURIComponent(noon)}&key=${CRON}`), ah = ahead.text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    ck('when the month is ahead there is no alert and nothing is said to change anything', (await get(`/api/ops/ads-rules?dry=1&now=${encodeURIComponent(noon)}&key=${CRON}`)).j.floor?.alerted === false && !/behind the revenue floor/i.test(ah));
    await world(); }

  console.log('-- the Autonomy page and Room to widen carry the ads’ side only');
  { const w = (await get('/api/ops/ads-widen', rb)).j;
    ck('Room to widen answers the Ads role with the floor beside it (no cost figures)', Array.isArray(w.opportunities) && w.floor && w.floor.status && !/"needed"|"mrr"|payroll/.test(JSON.stringify(w.floor)));
    ck('the Autonomy API is unchanged (light: it reads only what is saved), the floor is its own call', !('floor' in (await get('/api/ops/ads-autonomy')).j)); }

  console.log('-- privacy');
  { const blob = JSON.stringify([(await fc()).j, (await fl()).j, (await fl(rb)).j]), page = (await get('/ops/business?view=forecast&fresh=1')).text;
    ck('no name, address or marker in the forecast, the ads view or the page; no individual’s pay', !MARK.test(blob) && !MARK.test(page.replace(/<script[\s\S]*?<\/script>/g, '')) && !/25,?000\.00|sal\.one/.test(blob));
    ck('no phone number or key in the app’s log', !PHONE.test(appLog()) && !/mock-ads-token|mock-forecast-key/.test(appLog())); }
  ck('nothing, anywhere in this run, was written to Meta', (await metaWrites()) === w0);
  console.log(`floor-api (${PHASE}): ${good} ok, ${bad} FAIL`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL (threw)', e.stack || e.message); process.exit(1); });
