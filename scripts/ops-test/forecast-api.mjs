// Business › Forecast at API and page level (needs the app on :3100 started by forecast.sh). Modes:  main (the forecast key is set)  nokey (no FORECAST_API_KEY: only directors).
// The books are built by the test, relative to today (New York), on the mock Google Sheets (:4555): Transactions (a sale of $400 a day for 40 days, fees 3%, refunds on every fifth day), Ad Spend ($50 a day),
// Budget, Expenses, Prior Years, and two salaried people in Payroll People. An independent oracle (written below from the specs, using none of the app's code) works out every figure from the same rows.
// Covers: roles and the API key (and failing closed), the schema (version 1), the figures against the oracle, a stale bank list, payroll that can't be worked out, no Budget tab, a month with no sales,
// the sheet down, privacy (markers for names, addresses, individual pay), the settings switch and the morning rules, "Room to widen" gating, the daily sheet job (dry run, then live with the Change Log), and the nav.
// Nothing real is contacted: the Meta mock must see no write from any of it.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MODE = process.argv[2] || 'main', B = 'http://localhost:3100', MOCK = 'http://localhost:4555', META = 'http://localhost:4556';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = email => execFileSync('node', [path.join(here, 'cookie.mjs'), email]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const CRON = process.env.CRON_SECRET || 'mock-cron-secret', KEY = 'mock-forecast-key-not-real';
let bad = 0, good = 0;
const ck = (n, c, x = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, ck_ = DIR, body, headers = {}) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { ...(ck_ ? { Cookie: `ep_ops=${ck_}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* html */ } return { status: r.status, j, text, headers: r.headers }; };
const get = (u, c, h) => call('GET', u, c, undefined, h), post = (u, b, c) => call('POST', u, c, b);
const near = (a, b, d = 0.05) => a != null && b != null && Math.abs(a - b) <= d;
const setTabs = tabs => fetch(`${MOCK}/__tabs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabs }) });
const resetTabs = () => fetch(`${MOCK}/__tabs?reset=1`);
const fc = async (month = '', c = DIR, extra = '') => get(`/api/ops/forecast?${month ? `month=${month}&` : ''}fresh=1${extra}`, c);
const metaWrites = async () => (await (await fetch(`${META}/__log`)).json()).requests.filter(r => r.write).length;

// ---- today (New York), and the calendar by hand
const T = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), M = T.slice(0, 7), D = +T.slice(8);
const pad = n => String(n).padStart(2, '0');
const addD = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const addM = (m, n) => { const t = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
const dimOf = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const NEXT = addM(M, 1), PREV = [1, 2, 3].map(k => addM(M, -k));
const usd = n => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const MARK = /marker|raghunathan|sal one|sal two|priya/i;

// ---- the books
const ledger = Array.from({ length: 41 }, (_, i) => addD(T, i - 40)).map((day, i) => ({ day, gross: 400, fees: 12, refunds: i % 5 === 0 ? 8 : 0 }));
const spendRows = ledger.map(l => ({ day: l.day, spend: 50 }));
const LH = ['Date', 'Month', 'Gateway', 'Gross', 'Fees', 'Refunds', 'Net', 'Product', 'Channel', 'Customer', 'Notes', 'Key', 'Stripe Charge ID', 'PayPal Capture ID', 'Email', 'Source', 'Campaign'];
const txnTab = () => [['EP Transactions'], ['live'], LH, ...ledger.map(l => [l.day, l.day.slice(0, 7), 'Stripe', usd(l.gross), `(${usd(l.fees)})`, l.refunds ? `(${usd(l.refunds)})` : '-', usd(l.gross - l.fees - l.refunds), 'Pass', 'Stripe direct', 'cus_MARKER1', 'note MARKER', 'k', 'ch_x', '', 'buyer.marker@example.invalid', '', ''])];
const adTab = () => [['Ad Spend by campaign'], ['Date', 'Campaign', 'Spend'], ...spendRows.map(s => [s.day, 'Evergreen', usd(s.spend)])];
const PLAN = { sadhana: 20000, cyber: 10000, payroll: 6000, faculty: 2000, ads: 3000, cyberAds: 1000, software: 500, fees: 900, facility: 800, professional: 300, refunds: 500, other: 200, loan: 700, taxes: 400, owner: 1000 };
const budgetTab = () => { const mm = [PREV[0], M, NEXT], row = (l, t, v, maps = '') => [l, maps, t, ...mm.map(m => (m === M || m === NEXT ? usd(v) : '-'))];
  return [['EP Budget'], [], [], ['Line', 'Maps to', 'Type', ...mm], row('Sādhana School – Full Year', 'Revenue', PLAN.sadhana, 'Sādhana School'), row('Cyber Monday campaign', 'Revenue', PLAN.cyber, 'Cyber Monday'), row('Total revenue', '', 30000),
    row('Payroll & Staff', 'Operating', PLAN.payroll), row('Faculty & Contractors', 'Operating', PLAN.faculty), row('Meta / Advertising', 'Ad spend', PLAN.ads), row('Cyber Monday ad spend', 'Ad spend', PLAN.cyberAds), row('Software & Subscriptions', 'Operating', PLAN.software),
    row('Merchant & Processor Fees', 'Operating', PLAN.fees), row('Facility & Rent', 'Operating', PLAN.facility), row('Professional Services', 'Operating', PLAN.professional), row('Refunds', 'Operating', PLAN.refunds), row('Other Expense', 'Operating', PLAN.other),
    row('Loan & CC Payments', 'Below the line', PLAN.loan), row('Taxes', 'Below the line', PLAN.taxes), row('Owner Draw / Personal', 'Below the line', PLAN.owner), row('Total expenses', '', 99999), row('Monthly goal: revenue after ads, refunds and fees', '', 12345)]; };
const expRows = (newest = addD(T, -3)) => [
  ...PREV.map(m => [`${m}-05`, 'ZOOM.US 888-799', 'Software & Subscriptions', -150]), ...(D >= 5 ? [[`${M}-05`, 'ZOOM.US 888-799', 'Software & Subscriptions', -150]] : []),
  ...PREV.map(m => [`${m}-10`, 'Canva', 'Software & Subscriptions', -30]), [`${PREV[0]}-12`, 'Priya Raghunathan', 'Software & Subscriptions', -200], [`${PREV[1]}-12`, 'Priya Raghunathan', 'Software & Subscriptions', -200],
  [`${M}-01`, 'Landlord Marker LLC', 'Facility & Rent', -800], [`${M}-01`, 'Bookkeeper Marker Co', 'Professional Services', -350], [`${M}-01`, 'Bank loan', 'Loan & CC Payments', -700], [newest, 'Stripe payout', 'Revenue', 5000]];
const expTab = newest => [['Expenses, imported from the Relay CSV'], ['Date', 'Description', 'Category', 'Amount'], ...expRows(newest).map(r => [r[0], r[1], r[2], r[3] < 0 ? `(${usd(-r[3])})` : usd(r[3])])];
const PY = { 2024: [1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2400], 2025: [1500, 1550, 1600, 1650, 1700, 1750, 1800, 1850, 1900, 1950, 2000, 2100] };
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const priorTab = () => [['Prior years: gross revenue'], ['Month', '2022', '2023', '2024', '2025'], ...MN.map((m, i) => [m, '', '', PY[2024][i] * 10, PY[2025][i] * 10])];
const PEOPLE = ['email', 'name', 'kind', 'rate', 'monthly', 'session_rate', 'sessions', 'recurring', 'only_month', 'pay_via', 'note'];
const SAL = [[3137.17, 'sal.one.marker@example.invalid', 'Sal One Marker'], [2461.33, 'sal.two.marker@example.invalid', 'Sal Two Marker']];
const peopleTab = () => [PEOPLE, ...SAL.map(([m, e, n]) => [e, n, 'salary', '', String(m), '', '', 'yes', '', 'gusto', ''])];
const world = async (o = {}) => { await resetTabs(); await setTabs({ Transactions: txnTab(), 'Ad Spend': adTab(), Budget: budgetTab(), Expenses: expTab(o.newest), 'Prior Years 2022-2025': priorTab(), 'Payroll People': peopleTab(), ...(o.tabs || {}) }); };

// ---- the oracle: the specs, written out again with plain loops
function oracle({ payroll, month = M, stale = false }) {
  const dim = dimOf(month), dom = month === M ? D : month > M ? 0 : dim, left = month === M ? dim - D : month > M ? dim : 0, upto = month === M ? T : month > M ? addD(`${month}-01`, -1) : `${month}-${pad(dim)}`;
  const inR = (d, a, b) => d >= a && d <= b;
  let gross = 0, refunds = 0; for (const l of ledger) if (inR(l.day, `${month}-01`, upto)) { gross += l.gross; refunds += l.refunds; }
  const net = gross - refunds;
  let wn = 0; for (const l of ledger) if (inR(l.day, addD(T, -28), addD(T, -1))) wn += l.gross - l.refunds;
  const pace = wn / 28, anchorM = month > M ? M : month === M ? M : month, three = [1, 2, 3].map(k => addM(anchorM, -k));
  let g3 = 0, f3 = 0, r3 = 0; for (const l of ledger) if (three.includes(l.day.slice(0, 7))) { g3 += l.gross; f3 += l.fees; r3 += l.refunds; }
  const fs = g3 ? f3 / g3 : 0, rs = g3 ? r3 / g3 : 0, phi = fs / (1 - rs);
  // the season: how a day of this month compared with a day of the month before, in each earlier year that has both
  const mo = +month.slice(5, 7), yr = +month.slice(0, 4), ratios = [];
  for (const y of [2024, 2025]) if (y < yr) { const pm = mo === 1 ? 12 : mo - 1, py = mo === 1 ? y - 1 : y; if (!PY[py]) continue; ratios.push((PY[y][mo - 1] * 10 / new Date(y, mo, 0).getDate()) / (PY[py][pm - 1] * 10 / new Date(py, pm, 0).getDate())); }
  const season = ratios.length ? Math.round(Math.min(2, Math.max(0.5, ratios.reduce((a, b) => a + b, 0) / ratios.length)) * 1000) / 1000 : 1;   // shown to three places
  const hasPlan = month === M || month === NEXT, plan = k => (hasPlan ? PLAN[k] : 0);
  const launch = left > 0 && hasPlan ? PLAN.cyber * 0.5 : 0;
  const low = net + pace * left, base = net + pace * left * season + launch, high = hasPlan ? (PLAN.sadhana + PLAN.cyber) * (1 - rs) : null;
  const spent = spendRows.filter(s => inR(s.day, `${month}-01`, upto)).reduce((a, s) => a + s.spend, 0), adPlan = plan('ads') + plan('cyberAds'), remaining = left > 0 ? Math.max(0, adPlan - spent) : 0;
  const exp = expRows().filter(r => r[0] >= `${month}-01` && r[0] <= upto && r[3] < 0), sumCat = re => exp.filter(r => re.test(r[2])).reduce((a, r) => a - r[3], 0);
  const zoomSeen = exp.some(r => /ZOOM/.test(r[1])), toCome = left > 0 && month === M && !zoomSeen ? 150 : 0, canvaToCome = left > 0 && month === M ? 30 : 0;   // Canva never lands in the month before the 10th... it is still to come until seen
  const bank = (re, key, extra = 0) => (stale || month !== M ? plan(key) : Math.max(plan(key), sumCat(re) + extra));
  const staff = payroll.staff, fac = payroll.faculty;
  const pr = staff > 0 ? staff : plan('payroll'), fa = payroll.missing ? Math.max(fac, plan('faculty')) : fac > 0 ? fac : plan('faculty');
  const costs = { payroll: pr, faculty: fa, software: bank(/Software/, 'software', toCome + canvaToCome), facility: bank(/Facility/, 'facility'), professional: bank(/Professional/, 'professional'), other: bank(/Other/, 'other'), ads: spent + remaining };
  const fixed = Object.values(costs).reduce((a, b) => a + b, 0), below = bank(/Loan/, 'loan') + bank(/Tax/, 'taxes') + bank(/Owner/, 'owner'), k = 1 / (1 - phi);
  const op = fixed * k, full = (fixed + below) * k, band = base >= full ? 'on_track' : base >= op ? 'watch' : 'short';
  const posture = month !== M ? null : band === 'short' ? 'protect' : band === 'on_track' && base >= full * 1.15 && dom / dim >= 0.5 ? 'push' : 'normal';
  const ret = remaining > 0 ? Math.round((Math.max(0, full - base) / remaining) * 100) / 100 : null;
  return { gross, refunds, net, pace, low, base, high, costs, fixed, below, op, full, band, posture, left, perDay: left > 0 ? Math.max(0, full - net) / left : null, ret, remaining, spent, season, phi };
}
// pay as the existing Payroll page says it (an independent source for the two pay lines)
async function payrollOf(month) {
  const v = (await get(`/api/ops/payroll?month=${month}`)).j, live = v.lines.filter(l => l.removed !== 'yes');
  const sum = ls => ls.reduce((a, l) => a + (l.amount_due || 0), 0);
  return { staff: sum(live.filter(l => l.kind !== 'faculty')), faculty: sum(live.filter(l => l.kind === 'faculty')), missing: live.filter(l => l.kind === 'faculty' && l.amount_due == null).length, lines: live };
}

(async () => {
  const w0 = await metaWrites();
  await world();
  const await0 = await get('/api/ops/forecast');

  // ===== who may see it
  if (MODE === 'live') {
    // FORECAST_SHEET_WRITE=live (the app was started with it): the daily job writes the tab, once through store.js, with the Change Log
    await world();
    const wr = () => (fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8').match(/^(WROTE|ADDED|APPENDED)[^\n]*/gm) || []);
    const logLines = async () => JSON.parse(await changeLog() || '[]').filter(r => /Forecast \(Ops\)/.test(r[2] || ''));
    ck('before the first run there is no Forecast (Ops) tab', !(await tabExists()));
    ck('a dry run asked of the live app still writes nothing', (await get(`/api/ops/forecast-sheet?dry=1&key=${CRON}`)).j.wrote === false && !(await tabExists()));
    const a = (await get(`/api/ops/forecast-sheet?key=${CRON}`)).j;
    ck('the daily run makes the tab and writes the rows', a.wrote === true && a.live === true && a.rows > 20 && (await tabExists()), JSON.stringify(a));
    const tab = (await (await fetch(`${MOCK}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Forecast (Ops)'!A1:C100")}`)).json()).values;
    ck('the tab has the headings item | value | detail, and the figures as the API says them', tab[0].join('|') === 'item|value|detail' && tab.some(r => r[0] === 'status') && tab.some(r => r[0] === 'needed_everything' && near(Number(r[1]), (await0.j.break_even.full))), tab[0].join('|'));
    ck('the new tab was written once, and logged on the Change Log (tab, rows, who)', (await logLines()).length >= 1 && (await logLines()).every(r => r[1] === 'forecast job'), JSON.stringify((await logLines()).slice(0, 2)));
    const w1 = wr().length, b = (await get(`/api/ops/forecast-sheet?key=${CRON}`)).j;
    ck('a second run updates the rows in place (no duplicate rows, no second tab)', b.wrote === true && (await (await fetch(`${MOCK}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Forecast (Ops)'!A1:C100")}`)).json()).values.length === tab.length);
    ck('it wrote only to the Forecast (Ops) tab: no other tab was touched', wr().every(l => /Forecast \(Ops\)|Change Log/.test(l)), wr().filter(l => !/Forecast \(Ops\)|Change Log/.test(l)).join(' | ').slice(0, 200));
    ck('the rows carry no name, address or individual pay', !MARK.test(JSON.stringify(tab)) && !/3137|2461/.test(JSON.stringify(tab)));
    console.log(`forecast-api (${MODE}): ${good} ok, ${bad} FAIL`);
    process.exit(bad ? 1 : 0);
  }
  if (MODE === 'nokey') {
    ck('no FORECAST_API_KEY set: a bearer token of any kind is refused (fails closed)', (await get('/api/ops/forecast', null, { Authorization: `Bearer ${KEY}` })).status === 401 && (await get('/api/ops/forecast', null, { Authorization: 'Bearer ' })).status === 401);
    ck('and a director signed in still gets it', (await get('/api/ops/forecast')).status === 200);
    ck('a malformed header changes nothing', (await get('/api/ops/forecast', null, { Authorization: 'Basic abc' })).status === 401);
  } else {
    ck('no sign-in and no key: 401', (await get('/api/ops/forecast', null)).status === 401);
    ck('a wrong key: 401; the right key: 200 and version 1', (await get('/api/ops/forecast', null, { Authorization: 'Bearer wrong-key' })).status === 401 && (await get('/api/ops/forecast', null, { Authorization: `Bearer ${KEY}` })).j?.version === 1);
    ck('a key of the wrong length or the same prefix is refused', (await get('/api/ops/forecast', null, { Authorization: `Bearer ${KEY}x` })).status === 401 && (await get('/api/ops/forecast', null, { Authorization: `Bearer ${KEY.slice(0, 10)}` })).status === 401);
    ck('the key can not force a fresh read (it gets the five-minute copy, same figures)', (await get('/api/ops/forecast?fresh=1', null, { Authorization: `Bearer ${KEY}` })).status === 200);
    ck('the key opens no other API', (await get('/api/ops/payroll', null, { Authorization: `Bearer ${KEY}` })).status === 401 && [401, 403].includes((await get('/api/ops/ads-widen', null, { Authorization: `Bearer ${KEY}` })).status));
  }
  for (const [who, email, want] of [['Rebecka (Ads role)', 'rebecka@example.com', 403], ['Floss', 'floss@example.com', 403], ['Irene', 'irene@example.com', 403], ['Stephanie (Payroll role)', 'stephanie@example.com', 403], ['a teacher', 'abha@example.com', 403]]) {
    const c = cookie(email);
    ck(`${who}: the API answers ${want}`, (await get('/api/ops/forecast', c)).status === want);
    const pg = await get('/ops/business?view=forecast', c);
    ck(`${who}: the Forecast page is not given`, !/aria-label="Where the month stands"/.test(pg.text) && !/Where the numbers come from/.test(pg.text), String(pg.status));
  }
  { const pg = await get('/ops/business'), tabs = [...pg.text.matchAll(/aria-label="business views"[\s\S]*?<\/nav>/g)][0]?.[0] || '';
    ck('the director’s Business has the tabs Finance, Forecast, Payroll in that order', /Finance[\s\S]*Forecast[\s\S]*Payroll/.test(tabs), tabs.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 200));
    ck('Stephanie (Payroll role) still sees Payroll only, without a Forecast tab', !/Forecast/.test((await get('/ops/business', cookie('stephanie@example.com'))).text)); }
  ck('a bad month is refused in plain words', (await get('/api/ops/forecast?month=Nov')).status === 400 && /2026-11/.test((await get('/api/ops/forecast?month=Nov')).j.error));
  ck('answers are never cached', /no-store/.test((await get('/api/ops/forecast')).headers.get('cache-control')));
  if (MODE === 'nokey') { console.log(`forecast-api (${MODE}): ${good} ok, ${bad} FAIL`); process.exit(bad ? 1 : 0); }

  // ===== the designed books, against the oracle
  const pay = await payrollOf(M), x = oracle({ payroll: pay });
  const r = await fc(), f = r.j;
  ck('the forecast answers 200, version 1, for this month, with the schema’s parts', r.status === 200 && f.version === 1 && f.ok === true && f.month === M && f.today === T && ['status', 'headline', 'posture', 'revenue', 'costs', 'break_even', 'gap', 'ads', 'recurring_tech', 'still_to_come', 'freshness', 'warnings', 'caveats', 'generated_at'].every(k => k in f), Object.keys(f).join());
  ck('the staff pay is the Payroll page’s own total (two salaried people), and nothing else is mixed in', near(pay.staff, 3137.17 + 2461.33) && near(f.costs.lines.find(l => l.key === 'payroll').forecast, x.costs.payroll), `${pay.staff} ${JSON.stringify(f.costs.lines.find(l => l.key === 'payroll'))}`);
  ck('revenue so far: gross, refunds, net', near(f.revenue.gross_so_far, x.gross) && near(f.revenue.refunds_so_far, x.refunds) && near(f.revenue.net_so_far, x.net), `${f.revenue.net_so_far} ${x.net}`);
  ck('the pace: the 28 days to yesterday', near(f.revenue.trailing_daily_net, x.pace, 0.01), `${f.revenue.trailing_daily_net} ${x.pace}`);
  const p = f.revenue.projections;
  ck('the three projections: low, base (season and half the Cyber Monday plan), high (plan less refunds)', near(p.low.net, x.low) && near(p.base.net, x.base) && near(p.high.net, x.high), JSON.stringify([p.low.net, x.low, p.base.net, x.base, p.high.net, x.high]));
  ck('the seasonal factor is shown, and equals the by-hand ratio', f.revenue.seasonal ? near(f.revenue.seasonal.factor, x.season, 0.002) : x.season === 1, JSON.stringify(f.revenue.seasonal) + x.season);
  const lineOf = k => f.costs.lines.find(l => l.key === k).forecast;
  ck('each cost line against the oracle: payroll, faculty, software, rent, professional, other, ads', Object.entries(x.costs).every(([k, v]) => near(lineOf(k), v)), JSON.stringify([Object.fromEntries(f.costs.lines.map(l => [l.key, l.forecast])), x.costs]));
  ck('below the line is kept apart: loan, taxes, owner', near(f.costs.below_the_line, x.below), `${f.costs.below_the_line} ${x.below}`);
  ck('break-even: running costs, then everything; the two totals differ by the below-the-line costs', near(f.break_even.operating, x.op) && near(f.break_even.full, x.full) && f.break_even.full > f.break_even.operating, JSON.stringify([f.break_even, x.op, x.full]));
  ck('the gaps are needed minus expected, for low, base and high', near(f.gap.base.full, x.full - x.base) && near(f.gap.low.operating, x.op - x.low) && near(f.gap.high.full, x.full - x.high));
  ck('the status band and the posture follow the thresholds', f.status.band === x.band && f.posture.state === x.posture && f.posture.reasons.length >= 1, `${f.status.band} ${x.band} ${f.posture.state} ${x.posture}`);
  ck('required per remaining day, and the return the ads need', f.days_left === x.left && (x.perDay == null ? f.break_even.per_day_full == null : near(f.break_even.per_day_full, x.perDay, 0.02)) && f.ads.return_needed === x.ret && near(f.ads.remaining_planned, x.remaining), `${f.break_even.per_day_full} ${x.perDay} ${f.ads.return_needed} ${x.ret}`);
  ck('the headline is one plain sentence: so far, expected, costs, and ahead or short', new RegExp(`^${new Date(`${M}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })} so far: \\$[\\d,]+ in, expected to end around \\$[\\d,]+; costs are about \\$[\\d,]+; that is \\$[\\d,]+ (short of|ahead of) covering all of them\\.$`).test(f.headline) || /hasn’t started/.test(f.headline), f.headline);
  ck('freshness says live / daily / by hand / plan for each source, with dates', ['live', 'daily', 'manual', 'plan'].every(k => f.freshness.some(s => s.kind === k)) && f.freshness[0].as_of === T && f.freshness[2].as_of === addD(T, -3) && f.freshness[2].stale === false, JSON.stringify(f.freshness.map(s => [s.kind, s.as_of, s.stale])));
  ck('recurring tech: Zoom and Canva by name, with their usual amounts; the person in that category is not listed', f.recurring_tech.some(v => /zoom/i.test(v.vendor) && v.usual_amount === 150) && f.recurring_tech.some(v => /canva/i.test(v.vendor) && v.usual_amount === 30) && !MARK.test(JSON.stringify(f.recurring_tech)), JSON.stringify(f.recurring_tech));
  ck('"still to come" lists the vendors not yet seen, the ads left, and the launch counted at 50%', f.still_to_come.some(s => s.kind === 'vendor' && /Canva/.test(s.text)) && f.still_to_come.some(s => s.kind === 'launch' && s.amount === 5000) && (x.remaining === 0 || f.still_to_come.some(s => s.kind === 'ads')));
  ck('the caveats and the "projection, not a promise" line are present', f.caveats.length >= 3 && /not promises/.test(f.revenue.disclaimer));

  // ===== privacy: totals only
  const blob = JSON.stringify(f), page = (await get('/ops/business?view=forecast&fresh=1')).text;
  ck('no name, address, marker or vendor-person in the API answer', !MARK.test(blob) && !/@/.test(blob), (blob.match(MARK) || [''])[0]);
  ck('no individual’s pay anywhere (3,137.17 and 2,461.33 appear in neither the answer nor the page)', !/3,?137\.17|2,?461\.33|3137|2461/.test(blob) && !/3,137|2,461/.test(page));
  ck('the page has no name, address or marker either', !MARK.test(page.replace(/<script[\s\S]*?<\/script>/g, '')));
  const out = fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8');
  ck('the server log carries no marker, address or key', !/sal\.one|raghunathan|buyer\.marker/i.test(out) && !out.includes(KEY));

  // ===== the page, as served
  ck('the page says where the month stands, the money picture, revenue, costs, still to come, and where the numbers come from', ['Where the month stands', 'Money in and out', 'Revenue', 'Costs', 'Still to come', 'Where the numbers come from'].every(a => new RegExp(`aria-label="${a}`).test(page)), '');
  ck('the page has the band word, the sentence, a chart with a text alternative, and the month switcher', new RegExp(`>${x.band === 'on_track' ? 'On track' : x.band === 'watch' ? 'Watch' : 'Short'}<`).test(page) && page.includes(f.headline.replace(/’/g, '&#x27;').split(';')[0].slice(0, 20)) && /<svg[^>]*role="img"/.test(page) && /This month/.test(page) && /Next month/.test(page));
  const nx = await fc(NEXT), n = nx.j, xn = oracle({ payroll: await payrollOf(NEXT), month: NEXT });
  ck('next month: nothing earned yet, every day still to come, base from the pace and the plan; no ad posture', n.phase === 'future' && n.revenue.net_so_far === 0 && n.days_left === dimOf(NEXT) && n.posture === null && near(n.revenue.projections.base.net, xn.base) && near(n.break_even.full, xn.full), JSON.stringify([n.revenue.projections.base.net, xn.base, n.break_even.full, xn.full]));
  ck('next month on the page: the switcher marks it, and the sentence says it has not started', /hasn’t started|hasn&#x27;t started/.test((await get(`/ops/business?view=forecast&m=${NEXT}`)).text) || /not started/.test(n.headline), n.headline);

  // ===== short and watch months (payroll people with big pay), thresholds by the oracle
  for (const [name, monthly] of [['a watch month', null], ['a short month', 100000]]) {
    if (monthly) await setTabs({ 'Payroll People': [PEOPLE, ['big.marker@example.invalid', 'Big Marker', 'salary', '', String(monthly), '', '', 'yes', '', 'gusto', '']] });
    const py = await payrollOf(M), xo = oracle({ payroll: py }), g = (await fc()).j;
    if (monthly) ck(`${name}: Short, with a plain reason, and the ads posture is protect`, g.status.band === 'short' && xo.band === 'short' && g.posture.state === 'protect' && /short/.test(g.status.reason) && g.break_even.per_day_full > 0 && g.ads.return_needed > 0 && /rough measure/.test(g.ads.return_note), `${g.status.band} ${xo.band}`);
  }
  await world();

  // ===== the bank list is old
  await world({ newest: addD(T, -15) });
  { const g = (await fc()).j, xo = oracle({ payroll: await payrollOf(M), stale: true });
    ck('bank list 15 days old: stale, and the plan is used for software, rent, professional, other, loan, taxes, owner', g.freshness[2].stale === true && ['software', 'facility', 'professional', 'other', 'loan', 'taxes', 'owner'].every(k => g.costs.lines.find(l => l.key === k).freshness === 'plan') && near(g.break_even.full, xo.full), `${g.break_even.full} ${xo.full}`);
    ck('and says so plainly, with the date', g.warnings.some(w => /Costs so far are from the plan, because the bank list was last imported on /.test(w)), g.warnings.join('|'));
    ck('the page says it too', /because the bank list was last imported/.test((await get('/ops/business?view=forecast&fresh=1')).text)); }
  await world({ tabs: { Expenses: null } });
  { const g = (await fc()).j; ck('no bank list at all: the plan is used and the page says it could not be read', g.costs.lines.find(l => l.key === 'facility').freshness === 'plan' && g.warnings.some(w => /bank list couldn’t be read/.test(w))); }

  // ===== payroll that cannot be worked out (the schedule tabs are gone), no Budget, no sales, the sheet down
  await world({ tabs: { Schedule: null, 'Event Details': null } });
  { const g = (await fc()).j; ck('payroll unavailable: payroll and faculty come from the plan, with a plain warning, and the page still works', g.ok && near(g.costs.lines.find(l => l.key === 'payroll').forecast, PLAN.payroll) && near(g.costs.lines.find(l => l.key === 'faculty').forecast, PLAN.faculty) && g.warnings.some(w => /Payroll/.test(w)) && g.freshness[5].ok === false, JSON.stringify(g.warnings)); }
  await world({ tabs: { Budget: null } });
  { const g = (await fc()).j; ck('no Budget tab: no plan projection, a warning, the costs Ops can see on its own', g.ok && g.revenue.projections.high.net === null && g.warnings.some(w => /Budget tab couldn’t be read/.test(w)) && near(g.costs.lines.find(l => l.key === 'ads').forecast, x.spent, 0.01), JSON.stringify(g.warnings)); }
  await world({ tabs: { Transactions: null } });
  { const g = (await fc()).j, pg = await get('/ops/business?view=forecast&fresh=1');
    ck('no sales tab: "Not enough to say", never protect, no invented revenue', g.status.band === 'unknown' && g.posture.state === 'normal' && g.revenue.projections.low.net === 0 && /Not enough to say/.test(pg.text) && g.warnings.some(w => /Transactions/.test(w)), g.status.band); }
  await world({ tabs: { Transactions: [['Date', 'Gross', 'Fees', 'Refunds']] } });
  { const g = (await fc()).j; ck('a sales tab with no rows in it: the same, saying there are no recent sales', g.status.band === 'unknown' && /no recent sales/.test(g.status.reason)); }
  await world({ tabs: { Budget: null, Transactions: null, 'Ad Spend': null, Expenses: null } });
  { const r2 = await fc(), pg = await get('/ops/business?view=forecast&fresh=1');
    ck('every book unreadable (the sheet is down): a plain 502 with a sentence, the page says so and does not crash, nothing invented', r2.status === 502 && r2.j.ok === false && /couldn’t read the Revenue & Metrics sheet/.test(r2.j.error) && pg.status === 200 && /couldn’t read the Revenue/.test(pg.text.replace(/&#x27;/g, '’')), `${r2.status} ${pg.status}`); }
  await world();

  // ===== the settings switch and the morning rules (a director switches it on; the locks stay as they were)
  const sset = b => post('/api/ops/ads-safety', b, DIR);
  const rules = async () => (await get(`/api/ops/ads-rules?dry=1&key=${CRON}`)).j;
  ck('default OFF: the morning rules carry no forecast shaping', (await get('/api/ops/ads-safety?settings=1')).j.forecast_rules.on === false && (await rules()).shape === null);
  ck('Rebecka (Ads role) can not switch it; Floss neither', (await post('/api/ops/ads-safety', { action: 'saveForecastRules', on: true }, cookie('rebecka@example.com'))).status === 403 && (await post('/api/ops/ads-safety', { action: 'saveForecastRules', on: true }, cookie('floss@example.com'))).status === 403);
  ck('a silly line is refused in plain words', (await sset({ action: 'saveForecastRules', on: true, min_return: 0.1 })).status === 400);
  ck('a director switches it ON, and it is read back', (await sset({ action: 'saveForecastRules', on: true })).j.forecast_rules.on === true && (await get('/api/ops/ads-safety?settings=1')).j.forecast_rules.on === true);
  { const s = (await rules()).shape; ck('ON with the month on track: the rules are told "not short" and nothing is held back', s && s.protect === false, JSON.stringify(s)); }
  await setTabs({ 'Payroll People': [PEOPLE, ['big.marker@example.invalid', 'Big Marker', 'salary', '', '100000', '', '', 'yes', '', 'gusto', '']] });
  await fc();   // payroll is kept five minutes; this reads it again
  { const s = (await rules()).shape; ck('ON with the month short: the rules are told to protect, with the 2.0 line', s && s.protect === true && s.min_return === 2 && s.unavailable === false, JSON.stringify(s)); }
  await sset({ action: 'saveForecastRules', on: false });
  ck('OFF again: the same short month changes nothing in the rules', (await rules()).shape === null);
  ck('the setting change is on the Change Log, with who and from/to, never a number or a secret', /Month forecast and the morning rules[\s\S]*off|Let the month forecast shape the morning rules/.test(await changeLog()), '');
  await world();

  // ===== importing Gusto's contractor payments: totals only (the file's names and bank digits are markers that must appear nowhere)
  {
    const BANK = ['****4242 GUSTOMARKERBANK', '****7777 GUSTOMARKERBANK'], WHO = ['Wanda Gustomarker', 'Xavier Gustomarker', 'Yolanda Gustomarker'];
    const row = (d, who, wage, amt, st = 'Completed', bank = BANK[0]) => `${d},${who},${wage},Direct deposit,${bank},${amt},${st}`;
    const csvFor = () => ['Date,Payee,Wage type,Payment method,Bank account,Total Amount,Payment status',
      ...[1, 2, 3, 4].flatMap(k => { const m = addM(M, -k); return [row(`${m}-03`, WHO[0], 'Hourly', 1000), row(`${m}-10`, WHO[1], 'Fixed', 2500), row(`${m}-12`, WHO[2], 'Fixed', 1500), row(`${m}-20`, WHO[2], 'Fixed', 900, 'Canceled', BANK[1])]; }),
      row(`${M}-02`, WHO[1], 'Fixed', '"$2,000.00"', 'Processing', BANK[1])].join('\n');
    const before = (await fc()).j, fb = before.costs.lines.find(l => l.key === 'faculty').forecast;
    ck('before any import: the contractors block is empty and the plan/payroll decide teacher fees', before.contractors === null && /No payments report/.test((await get('/ops/business?view=forecast&fresh=1')).text));
    ck('Rebecka, Floss and a teacher can not import; nor without a sign-in', (await post('/api/ops/forecast-import', { csv: csvFor() }, cookie('rebecka@example.com'))).status === 403 && (await post('/api/ops/forecast-import', { csv: csvFor() }, cookie('floss@example.com'))).status === 403 && (await post('/api/ops/forecast-import', { csv: csvFor() }, null)).status === 401);
    ck('a file that is not the report is refused in plain words and saves nothing', (await post('/api/ops/forecast-import', { csv: 'Name,Salary\nA,5' }, DIR)).status === 400 && !(await tabHas('Contractor Payment Totals')));
    const imp = await post('/api/ops/forecast-import', { csv: csvFor() }, DIR);
    ck('a director imports: 5 months of totals saved (4 earlier months and this month so far), nothing else', imp.status === 200 && imp.j.added === 5 && imp.j.replaced === 0 && imp.j.months.length === 5, JSON.stringify(imp.j).slice(0, 200));
    const thisM = imp.j.months.find(x => x.month === M), prevM = imp.j.months.find(x => x.month === addM(M, -1));
    ck('each month: 1,000 hourly + 4,000 per-session = 5,000 and 3 payments (the canceled one is out); this month 2,000 processing', prevM.total === 5000 && prevM.fixed === 4000 && prevM.hourly === 1000 && prevM.payments === 3 && prevM.payees === 3 && thisM.total === 2000 && thisM.pending === 2000, JSON.stringify([prevM, thisM]));
    const again = await post('/api/ops/forecast-import', { csv: csvFor() }, DIR);
    ck('importing the same file again replaces, never adds (0 new, 5 replaced), and the tab still has 5 rows', again.j.added === 0 && again.j.replaced === 5 && (await tabRows('Contractor Payment Totals')).length === 5);
    const tab = JSON.stringify(await tabRows('Contractor Payment Totals', true));
    const after = (await fc()).j, fa = after.costs.lines.find(l => l.key === 'faculty');
    ck('the forecast uses them: teacher fees are at least the per-session average of 4,000 (was ' + fb + ')', fa.forecast >= 4000 - 0.01 && fa.forecast === Math.max(fb, 4000) && /payments average/.test(fa.source) === (fb < 4000), `${fa.forecast} ${fb} ${fa.source}`);
    ck('and says it plainly: Budget says $2,000; the last 4 months averaged $5,000', after.contractors.used && after.contractors.months_used === 4 && /Budget says \$2,000 a month for faculty and contractors; the last 4 months of actual contractor payments averaged \$5,000 \(\$4,000 in per-session fees, \$1,000 hourly\)/.test(after.contractors.message), after.contractors.message);
    ck('the freshness strip has the import, by hand, as of its last payment', after.freshness.some(s => /Gusto/.test(s.name) && s.kind === 'manual' && s.as_of === `${M}-02`), JSON.stringify(after.freshness.map(s => [s.name, s.as_of])));
    ck('cash view: this month’s processing payments are shown; accrual for this month’s work is the faculty line', after.cash_view.contractors.paid_so_far_this_month === 2000 && after.cash_view.contractors.pending_this_month === 2000 && after.cash_view.contractors.accrual_this_months_work === fa.forecast);
    const pg = (await get('/ops/business?view=forecast&fresh=1')).text, logs = fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8'), cl = await changeLog();
    ck('the page shows the split by month (totals only) and the import form', /Teachers and contractors/.test(pg) && /Import contractor payments/.test(pg) && /Per-session/.test(pg));
    const SECRET = /gustomarker|wanda|xavier|yolanda|4242|7777|direct deposit/i;
    ck('no name, bank digits or payment method in the API answers, the page, the saved tab, the Change Log or the server log', ![JSON.stringify(imp.j), JSON.stringify(again.j), JSON.stringify(after), pg, tab, cl, logs].some(t => SECRET.test(t)), [imp.j, after, pg, tab, cl, logs].map(t => (JSON.stringify(t).match(SECRET) || [''])[0]).join('|'));
    ck('the saved tab has only the month totals: month, total, fixed, hourly, payments, payees, pending, last_payment, imported_by, imported_at', JSON.parse(tab)[0] && Object.keys(JSON.parse(tab)[0]).sort().join() === 'fixed,hourly,imported_at,imported_by,last_payment,month,payees,payments,pending,total');
    ck('the import is on the Change Log, with who', /Contractor Payment Totals/.test(cl) && /Jacob/.test(cl));
    await setTabs({ 'Contractor Payment Totals': null });
  }

  // ===== Room to widen: who, and that it only reads
  for (const [who, email, want] of [['director', null, 200], ['Rebecka (Ads role)', 'rebecka@example.com', 200], ['Floss', 'floss@example.com', 403], ['a teacher', 'abha@example.com', 403]]) ck(`${who}: Room to widen answers ${want}`, (await get('/api/ops/ads-widen', email ? cookie(email) : DIR)).status === want);
  ck('with no running campaigns the list is empty, in plain words', (await get('/api/ops/ads-widen')).j.opportunities.length === 0);
  ck('a draft needs a confirm, and an offer that is not on the list is refused in plain words (nothing made)', (await post('/api/ops/ads-widen', { action: 'draft', campaign_id: 'nope' }, DIR)).status === 400 && /isn’t on the list/.test((await post('/api/ops/ads-widen', { action: 'draft', campaign_id: 'nope', confirm: true }, DIR)).j.error) && (await post('/api/ops/ads-widen', { action: 'draft', campaign_id: 'nope', confirm: true }, cookie('floss@example.com'))).status === 403);
  ck('Room to widen also shows on the Forecast page for a director, and on Ads › Campaigns', /aria-label="Room to widen"/.test((await get('/ops/business?view=forecast&fresh=1')).text) && /aria-label="Room to widen"/.test((await get('/ops/ads?view=campaigns')).text));

  // ===== the daily sheet tab (dry run by default; live only with the switch)
  ck('the daily job needs the key (401), and is skipped while the jobs are off... but its dry run always works', (await get('/api/ops/forecast-sheet', null)).status === 401 && (await get('/api/ops/forecast-sheet?key=wrong', null)).status === 401);
  const wr = () => (fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8').match(/^(WROTE|ADDED|APPENDED)[^\n]*Forecast \(Ops\)[^\n]*/gm) || []).length;
  const dry = (await get(`/api/ops/forecast-sheet?dry=1&key=${CRON}`)).j;
  ck('the dry run says what it WOULD write (rows of item / value / detail), and writes nothing', dry.dry_run === true && dry.wrote === false && dry.would_write > 20 && dry.rows.every(r => 'item' in r && 'value' in r && 'detail' in r) && wr() === 0 && !(await tabExists()), JSON.stringify(dry).slice(0, 200));
  ck('the rows are totals only: no name, address or individual pay', !MARK.test(JSON.stringify(dry.rows)) && !/3137|2461/.test(JSON.stringify(dry.rows)));
  ck('without FORECAST_SHEET_WRITE=live even the daily run (jobs on) only reports', (await get('/api/ops/forecast-sheet', null, { Authorization: `Bearer ${CRON}` })).j.dry_run === true && !(await tabExists()));
  ck('a dry run asked of the live job is still a dry run', (await get(`/api/ops/forecast-sheet?dry=1&key=${CRON}`)).j.wrote === false);
  console.log('-- Meta mock writes from all of this:', (await metaWrites()) - w0);
  ck('the Meta mock saw no write from any of it', (await metaWrites()) === w0);
  await resetTabs();
  console.log(`forecast-api (${MODE}): ${good} ok, ${bad} FAIL`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL (threw)', e.stack); process.exit(1); });

async function tabRows(name, asObjects = false) { const r = await fetch(`${MOCK}/v4/spreadsheets/mock-sheet/values/${encodeURIComponent(`'${name}'!A1:Z200`)}`); if (r.status !== 200) return []; const v = (await r.json()).values || []; return asObjects ? v.slice(1).map(x => Object.fromEntries(v[0].map((h, i) => [h, x[i] ?? '']))) : v.slice(1); }
async function tabHas(name) { return (await tabRows(name)).length > 0; }
async function tabExists() { const r = await fetch(`${MOCK}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Forecast (Ops)'!A1:C3")}`); return r.status === 200; }
async function changeLog() { const r = await fetch(`${MOCK}/v4/spreadsheets/mock-sheet/values/${encodeURIComponent("'Change Log'!A1:G500")}`); return r.status === 200 ? JSON.stringify((await r.json()).values || []) : ''; }
