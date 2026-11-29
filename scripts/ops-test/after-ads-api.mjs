// Business › Finance › After ad costs, at API level (needs the app on :3100, started by after-ads.sh). `source env.sh`, then:
//   node after-ads-api.mjs ok          the designed 14-month revenue sheet (after-ads-world.mjs) and the mock P&L: roles; every month's net sales, refunds, fees, ad spend, after ad costs and return per $1 against an
//                                      independent oracle; this month by hand; new customers (5 or more) and the 90-day value once the Customer value ledger has read the sales; products and shares; the year to date;
//                                      the reads (five single columns, cached, nothing written); no buyer, email, id or note anywhere
//   node after-ads-api.mjs sheetdown   the sales tab refuses the sheet: JSON, a plain reason, the ad spend still shown, nothing after ad costs invented
//   node after-ads-api.mjs dbdown      (app started with MOCK_DBFAIL=quota) the database is out: the sales, ad spend and after-ad-costs numbers still show; the customer part says why it can't
// Mock only; no real sheet, database or Meta is contacted.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sheet, expected, MARKERS, monthAgo } from './after-ads-world.mjs';
import { nyDate } from '../../lib/ops/adssync.js';

const PHASE = process.argv[2] || 'ok';
const B = 'http://localhost:3100', MOCK = 'http://localhost:4555';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0;
const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, ck_ = DIR, body) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { ...(ck_ ? { Cookie: `ep_ops=${ck_}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { j = null; } return { status: r.status, text, j, type: r.headers.get('content-type') || '' }; };
const txns = body => fetch(`${MOCK}/__txns`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const reads = () => fetch(`${MOCK}/__txns`).then(r => r.json()).then(j => j.reads);
const wroteSheet = () => (fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8').match(/^.*(WROTE|APPENDED).*$/gm) || []).length;
const get = (c = DIR) => call('GET', '/api/ops/after-ad-costs', c);

const NOW = new Date(), YR = NOW.getFullYear(), CUR = NOW.getMonth() + 1, today = nyDate();
// the mock P&L (mock.mjs): Meta ad spend of $2,500 + $60 x the month number, for this year's months up to this month; every other month has nothing, so it is "not recorded"
const spend = m => (m.startsWith(`${YR}-`) && Number(m.slice(5)) <= CUR ? (2500 + 60 * Number(m.slice(5))) * 100 : null);
const world = expected({ today, spend });
const seen = [];

(async () => {
  console.log(`-- ${PHASE}: who may see it`);
  const everyone = [['Rebecka (Ads role)', 'rebecka@example.com'], ['Floss', 'floss@example.com'], ['Irene', 'irene@example.com'], ['Ichha', 'ichha@example.com'], ['Stephanie', 'stephanie@example.com'], ['a teacher', 'abha@example.com'], ['nobody signed in', '']];
  const dir = await get(); seen.push(dir.text);
  ck('the director gets JSON with status 200', dir.status === 200 && /json/.test(dir.type) && dir.j && Array.isArray(dir.j.months), dir.text.slice(0, 200));
  for (const [who, email] of everyone) { const r = await get(email ? cookie(email) : ''); seen.push(r.text); ck(`${who}: 403, as JSON, with no figures (Finance is for directors, and so is this)`, r.status === 403 && /json/.test(r.type) && r.j?.error && !r.j.months, `${r.status} ${r.text.slice(0, 80)}`); }

  if (PHASE === 'sheetdown') {
    await txns({ values: sheet(), status: 403 });
    const r = await get(); seen.push(r.text); const d = r.j;
    ck('the sales tab refuses the sheet: still JSON, status 200, the answer says why in plain words', r.status === 200 && /json/.test(r.type) && d.sources.money.ok === false && /isn’t shared with the dashboard/.test(d.sources.money.reason) && /Couldn’t read your revenue sheet/.test(d.sources.money.reason), d.sources?.money?.reason);
    ck('the ad spend is still shown for the months the P&L has (this year’s, up to this month)', d.sources.spend.ok === true && d.months.every(m => m.spend_cents === spend(m.month)), JSON.stringify(d.months.map(m => m.spend_cents)));
    ck('nothing after ad costs, no return per $1 and no products are made up without the sales', d.months.every(m => m.money === null && m.after_cents === null && m.back_per_dollar === null) && d.products === null && d.strip.this_month.after_cents === null && d.ytd.months === 0);
    ck('the reason carries no sheet id, address or key', !/1gK_02|https?:|docs\.google|token|key/i.test(JSON.stringify(d.sources)), JSON.stringify(d.sources));
    ck('the Meta-only and before-other-costs notes are still there', d.notes.some(n => /Meta only/.test(n)) && d.notes.some(n => /before teacher payouts, taxes/.test(n)));
    console.log(bad ? `FAILED ${bad}` : 'ALL OK'); process.exit(bad ? 1 : 0);
  }

  await txns({ values: sheet() });
  const w0 = wroteSheet();

  console.log('-- the money, month by month (before the Customer value ledger has read anything)');
  const r1 = await get(); seen.push(r1.text); const d = r1.j, by = Object.fromEntries(d.months.map(m => [m.month, m]));
  ck('JSON, status 200, thirteen months: the last twelve and this month so far, oldest first, and the data as-of time', r1.status === 200 && d.months.length === 13 && d.months[12].month === monthAgo(0) && d.months[0].month === monthAgo(12) && d.months[12].now === true && !isNaN(Date.parse(d.as_of)), d.months.map(m => m.month).join());
  ck('the month before the window (14 months ago) is not in the answer at all', !JSON.stringify(d).includes(monthAgo(13)) && !JSON.stringify(d).includes(`"${monthAgo(13)}`));
  for (const w of world.months) {
    const m = by[w.month], i = m?.money;
    ck(`${w.month}: sales ${w.gross}, refunds ${w.refunds}, fees ${w.fees}, net ${w.net} (cents), ${w.sales} sales`, !!i && i.gross_cents === w.gross && i.refunds_cents === w.refunds && i.fees_cents === w.fees && i.net_cents === w.net && i.sales === w.sales, JSON.stringify(i));
    ck(`${w.month}: ad spend ${w.spend == null ? 'not recorded' : w.spend}, after ad costs ${w.after}, back per $1 ${w.back}`, m.spend_cents === w.spend && m.after_cents === w.after && m.back_per_dollar === w.back, JSON.stringify([m.spend_cents, m.after_cents, m.back_per_dollar]));
  }
  console.log('-- by hand');
  const t = by[monthAgo(0)].money, one = by[monthAgo(1)].money;
  ck('this month: sales $580.00, refunds $0, fees $19.52, net sales $560.48 (six customers on the 1st plus three sales with no email)', t.gross_cents === 58000 && t.refunds_cents === 0 && t.fees_cents === 1952 && t.net_cents === 56048 && t.sales === 9, JSON.stringify(t));
  ck('last month: a $50 sale refunded in full, a PayPal $120 (fee $4.68): sales $700, refunds $50, fees $23.90, net $626.10', one.gross_cents === 70000 && one.refunds_cents === 5000 && one.fees_cents === 2390 && one.net_cents === 62610, JSON.stringify(one));
  ck('this month after ad costs is net sales minus the P&L’s Meta ad spend, and the return is net sales divided by that spend (all sales)', by[monthAgo(0)].after_cents === 56048 - spend(monthAgo(0)) && by[monthAgo(0)].back_per_dollar === Math.round((56048 / spend(monthAgo(0))) * 100) / 100, JSON.stringify([by[monthAgo(0)].after_cents, by[monthAgo(0)].back_per_dollar]));
  ck('the sheet’s own Net column ($0.01 on every row here) and the stray rows (a bad date with $77, a TOTAL line with $99,999) change nothing', d.months.reduce((s, m) => s + m.money.gross_cents, 0) === world.months.reduce((s, m) => s + m.gross, 0));
  ck('a month with no ad spend in the P&L is "not recorded": no after-ad-costs number, no return, and it is not counted as $0', d.months.filter(m => spend(m.month) == null).every(m => m.spend_cents === null && m.after_cents === null && m.back_per_dollar === null) && d.months.some(m => spend(m.month) == null), d.months.map(m => m.spend_cents));

  console.log('-- the strip, the year to date and the notes');
  ck(`the strip: this month so far ${world.strip.this}, last month ${world.strip.last}, the average of the ${world.strip.avgMonths} earlier months with ad spend ${world.strip.avg}`, d.strip.this_month.after_cents === world.strip.this && d.strip.last_month.after_cents === world.strip.last && d.strip.average.after_cents === world.strip.avg && d.strip.average.months === world.strip.avgMonths, JSON.stringify(d.strip));
  ck('the aim is the $50,000 to $80,000 reference band and the return line is $1.50, stated as numbers to draw, with no forecast or projection in the answer', d.strip.aim.low_cents === 5000000 && d.strip.aim.high_cents === 8000000 && d.strip.return_line === 1.5 && !/forecast|project|predict/i.test(Object.keys(d).join() + Object.keys(d.strip).join()));
  ck(`the year to date counts only this year's months that have both sales and ad spend: ${world.ytd.months} months, net ${world.ytd.net}, spend ${world.ytd.spend}, after ${world.ytd.after}`, d.ytd.months === world.ytd.months && d.ytd.net_cents === world.ytd.net && d.ytd.spend_cents === world.ytd.spend && d.ytd.after_cents === world.ytd.after && d.ytd.back_per_dollar === (world.ytd.spend ? Math.round((world.ytd.net / world.ytd.spend) * 100) / 100 : null), JSON.stringify(d.ytd));
  const notes = d.notes.join('\n');
  ck('the caveats: Stripe and PayPal in the ledger, sales before the backfill may be missing, Meta only, before teacher payouts and taxes, what Finance does, one refund per sale month', /Stripe and PayPal charges/.test(notes) && /before the sheet’s backfill may be missing/.test(notes) && /Meta only/.test(notes) && /before teacher payouts, taxes, salaries and every other cost/.test(notes) && /Finance’s own “Revenue after ads”/.test(notes) && /Operating profit/.test(notes) && /month of the sale/.test(notes), notes.slice(0, 400));
  ck('the notes say which months have no ad spend (not counted as $0)', /Meta ad spend is not recorded in the P&L tab for/.test(notes) && /not counted as \$0/.test(notes) || d.months.every(m => m.spend_cents != null));

  console.log('-- by product');
  for (const [key, want] of [['last3', world.last3], ['ytd', world.year]]) {
    const got = d.products[key], names = got.rows.map(r => r.name).sort().join(), exp = Object.keys(want.shown).sort().join();
    ck(`${key}: the same product groups (anything under 5 sales in these months is in "Other"): ${exp}`, names === exp, names);
    ck(`${key}: each group’s net and share match (${Object.entries(want.shown).map(([n, p]) => `${n} ${p.net} ${p.share}%`).join('; ')})`, got.rows.every(r => r.net_cents === want.shown[r.name].net && Math.abs(r.share - want.shown[r.name].share) < 0.11) && got.total_cents === want.total, JSON.stringify(got.rows));
  }
  ck('Retreat Deposit (3 sales in the last 3 months) is folded into "Other", never shown by name', !JSON.stringify(d.products).includes('Retreat Deposit') && d.products.last3.rows.some(r => r.name === 'Other'));
  ck('shares of the three months add to about 100', Math.abs(d.products.last3.rows.reduce((s, r) => s + r.share, 0) - 100) < 0.5);

  console.log('-- before the Customer value ledger has read the sales');
  if (PHASE === 'ok') ck('the customer part is fine but empty, and says so: every month "before" the ledger, nothing invented', d.sources.customers.ok === true && d.sources.customers.empty === true && d.months.every(m => m.new_customers.status === 'before' && m.cost_per_new.status === 'before' && m.value_90.status === 'before') && d.value_90.status === 'early');

  console.log('-- the reads: five single columns, cached, nothing written');
  const rs = await reads(), cols = rs.filter(x => x !== 'A1:AZ10');
  ck('one look at the heading rows, then Date, Gross, Fees, Refunds and Product, one column each: never the email, id, name or note columns', rs.includes('A1:AZ10') && cols.length === 5 && cols.every(x => /^([ADEFH])4:\1$/.test(x)) && new Set(cols).size === 5, rs.join(' '));
  await get(); await get();
  ck('asking twice more reads nothing more from the sheet (the sheet reads are cached for five minutes)', (await reads()).length === rs.length, (await reads()).join(' '));

  if (PHASE === 'dbdown') {
    console.log('-- the database is out');
    ck('the sales, the ad spend and the after-ad-costs numbers all still show', d.sources.money.ok && d.sources.spend.ok && d.months.every(m => m.after_cents === world.months.find(w => w.month === m.month).after) && d.ytd.after_cents === world.ytd.after);
    ck('the customer part says plainly that the database is out, and why (a limit was reached), as JSON; no address or key', d.sources.customers.ok === false && /Couldn’t read the customer ledger just now: the database host says a limit was reached/.test(d.sources.customers.reason) && !/postgres|neon|password|https?:/i.test(d.sources.customers.reason), d.sources.customers.reason);
    ck('every customer figure is "unavailable", not zero', d.months.every(m => m.new_customers.status === 'unavailable' && m.cost_per_new.status === 'unavailable' && m.value_90.status === 'unavailable') && d.value_90.status === 'unavailable');
    ck('nothing was written to the sheet', wroteSheet() === w0);
    ck('no buyer, address or id anywhere in any answer', !MARKERS.test(seen.join('\n')), (seen.join('\n').match(MARKERS) || [])[0]);
    console.log(bad ? `FAILED ${bad}` : 'ALL OK'); process.exit(bad ? 1 : 0);
  }

  console.log('-- the Customer value ledger reads the sales, then new customers and their 90-day value appear');
  let run; for (let i = 0; i < 6; i++) { run = await call('POST', '/api/ops/ads-customers', DIR, { action: 'run' }); seen.push(run.text); if (run.j?.view?.coverage && !run.j.view.coverage.importing) break; await new Promise(r => setTimeout(r, 1500)); }
  const peopleExpected = world.months.reduce((s, m) => s + (m._c.n), 0);
  ck('the ledger has read the sheet (customers in the window match the oracle)', run.status === 200 && run.j.view.coverage.importing === false && run.j.view.coverage.customers >= peopleExpected, run.text.slice(0, 200));
  const r2 = await get(); seen.push(r2.text); const e = r2.j, by2 = Object.fromEntries(e.months.map(m => [m.month, m]));
  ck('the customer part is now readable and not empty', e.sources.customers.ok && !e.sources.customers.empty);
  for (const w of world.months) {
    const m = by2[w.month];
    const nOk = w.new === 'few' ? m.new_customers.status === 'few' && m.new_customers.n === undefined && m.new_customers.text === 'fewer than 5' && m.cost_per_new.status === 'few' && m.cost_per_new.cents === undefined : m.new_customers.status === 'ok' && m.new_customers.n === w.new;
    ck(`${w.month}: new customers ${w.new}${w.new === 'few' ? ' (fewer than 5: no number at all)' : ''}`, nOk, JSON.stringify(m.new_customers));
    if (w.new !== 'few') {
      ck(`${w.month}: cost per new customer ${w.cost == null ? 'none (no ad spend)' : w.cost}, 90-day value ${w.old ? w.v90 : 'too early'}`, (w.cost == null ? m.cost_per_new.status === 'no_spend' : m.cost_per_new.status === 'ok' && m.cost_per_new.cents === w.cost) && (w.old ? m.value_90.status === 'ok' && m.value_90.avg_cents === w.v90 : m.value_90.status === 'early'), JSON.stringify([m.cost_per_new, m.value_90]));
    }
  }
  ck('a refund in full takes a customer out of the count (month 1: 8 first purchases, 7 customers; month 3: 5 first purchases, 4 customers, so "fewer than 5")', by2[monthAgo(1)].new_customers.n === 7 && by2[monthAgo(3)].new_customers.status === 'few');
  ck('a month with nobody new (5 months ago) and a month with 3 or 4 are all "fewer than 5", never "0" or "3"', ['5', '2', '8'].every(k => by2[monthAgo(Number(k))].new_customers.status === 'few') && !/"n":(0|3|4)\b/.test(JSON.stringify(e.months.map(m => m.new_customers))));
  ck(`the average new customer after 90 days is ${world.v90?.avg} from ${world.v90?.customers} customers in months old enough (months under 5 are not added in)`, e.value_90.status === 'ok' && e.value_90.avg_cents === world.v90.avg && e.value_90.customers === world.v90.customers, JSON.stringify(e.value_90));
  ck('the money figures did not change when the customer part arrived', e.months.every(m => m.after_cents === by[m.month].after_cents && m.money?.net_cents === by[m.month].money?.net_cents));

  console.log('-- no person anywhere, nothing written');
  for (const u of ['/ops/business?view=finance', '/ops/ads?view=customers']) seen.push((await call('GET', u, DIR)).text);
  const all = seen.join('\n');
  ck('no buyer, email, customer id, charge id or note in any answer or page', !MARKERS.test(all), (all.match(MARKERS) || [])[0]);
  ck('no 64-character identity key in any answer', !/\b[0-9a-f]{64}\b/.test(JSON.stringify([d, e])));
  ck('nothing was written to the revenue sheet by any of this', wroteSheet() === w0);
  const log = fs.readFileSync(path.join(here, 'out/next.log'), 'utf8') + fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8');
  ck('no buyer or marker in the app’s log or the mock’s log', !/sb[ .]marker|SBMARKER/i.test(log));
  console.log(bad ? `FAILED ${bad}` : 'ALL OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL crashed', e.stack || e); process.exit(1); });
