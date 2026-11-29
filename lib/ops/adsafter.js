// Business › Finance › "After ad costs": the scoreboard for Jake's goal, which is to be back at $50-80K a month AFTER ad costs, with at least $1.50 back for every $1 spent.
// (The $50-80K is an aspiration, shown as a reference band on the chart. Nothing here promises or forecasts it.) READ ONLY: nothing here writes anywhere.
//
// WHERE EACH NUMBER COMES FROM (one source each, so nothing is ever counted twice)
//   Money in    the "Transactions" tab of the Revenue & Metrics sheet (Make fills it from Stripe and PayPal), the columns Date, Gross, Refunds, Fees and Product, found BY HEADING like the Customer value
//               reader does (lib/ops/adscustomers.js findHeadings). Only those five columns are read (one column at a time), so no email, name, id or note is ever read or kept; the heading rows are looked at once to find the columns. Net = Gross - Refunds - Fees, a row's refunds and fees
//               count in the month of the row (the sheet has one date per row).
//   Ad spend    the P&L tab's "Meta ad spend" line of the same sheet (Make fills it from Meta): the line Business › Finance already shows, month by month (lib/ops/metrics.js loadAdSpend). It is the most complete
//               source: whole months of the whole account (campaigns made in Ops and not), where the dashboard's own synced results hold only Ops campaigns, and only since Ops started syncing. A month the
//               P&L has no figures for is "not recorded" and is left out of every after-ad-costs number, never counted as $0.
//   New customers and what a new customer is worth after 90 days: the Customer value ledger in the database (ads_customers, lib/ops/adscustomers.js). A month with fewer than 5 new customers shows no number.
// Every read is a cached sheet read (the Google helper's default, 5 minutes) or one cheap query; the page loads this through an API that always answers JSON, with a plain reason for each part that could not be read.
import { readRange, colLetter } from '../google.js';
import { adsQuery, dbReason } from './adsdb.js';
import { findHeadings, sheetDate, centsOfCell, nameOf, sheetProblem, LEDGER_TAB, MIN_GROUP, makeIds, NOT_SET_UP } from './adscustomers.js';
import { loadAdSpend, metricsSheetId } from './metrics.js';
import { nyDate, addDays } from './adssync.js';

const AIM = { low_cents: 5000000, high_cents: 8000000 };   // Jake's aspiration: $50,000 to $80,000 a month after ad costs (a reference band only)
const RETURN_LINE = 1.5;   // at least $1.50 back for every $1 spent (Jake's goal; Settings holds the floor the rules use, this is the goal itself)
const WINDOW_MONTHS = 12;          // the last 12 months, plus this month so far
const NAMES = [['date', 'Date'], ['gross', 'Gross'], ['refunds', 'Refunds'], ['fees', 'Fees'], ['product', 'Product']];
const HEAD_ROWS = 10;

const monthOf = day => day.slice(0, 7);
const monthStart = m => `${m}-01`;
const monthEnd = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shift = (m, n) => { const [y, mo] = m.split('-').map(Number), d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const monthsFor = today => Array.from({ length: WINDOW_MONTHS + 1 }, (_, i) => shift(monthOf(today), i - WINDOW_MONTHS));
const label = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const ratio = (a, b) => Math.round((a / b) * 100) / 100;

// ---- Money in: the Transactions tab, five columns, summed by month. Never throws: { ok: false, reason } when the tab can't be read.
async function readMoney() {
  const sheet = metricsSheetId();
  try {
    const head = findHeadings(await readRange(sheet, `'${LEDGER_TAB}'!A1:AZ${HEAD_ROWS}`), NAMES), at = head.at;
    if (!head.row) return { ok: false, reason: `Your revenue sheet’s ${LEDGER_TAB} tab has no row of headings, so its sales can’t be read.` };
    const lacking = ['date', 'gross'].filter(k => at[k] === undefined);
    if (lacking.length) return { ok: false, reason: `Your revenue sheet’s ${LEDGER_TAB} tab has no column headed “${NAMES.find(n => n[0] === lacking[0])[1]}”, so its sales can’t be read.` };
    const cols = {};
    await Promise.all(NAMES.filter(([k]) => at[k] !== undefined).map(async ([k]) => { const L = colLetter(at[k]); cols[k] = await readRange(sheet, `'${LEDGER_TAB}'!${L}${head.row + 1}:${L}`); }));
    const cell = (k, i) => cols[k]?.[i]?.[0], months = {}, products = {};
    let first = '', rows = 0;
    for (let i = 0; i < (cols.date || []).length; i++) {
      const when = sheetDate(cell('date', i));
      if (!when) continue;
      const gross = centsOfCell(cell('gross', i)), refunds = centsOfCell(cell('refunds', i), { size: true }), fees = centsOfCell(cell('fees', i), { size: true });
      if (!gross && !refunds && !fees) continue;
      rows++;
      const m = monthOf(when.day), t = (months[m] ||= { gross: 0, refunds: 0, fees: 0, sales: 0 }), net = gross - refunds - fees;
      t.gross += gross; t.refunds += refunds; t.fees += fees; if (gross > 0) t.sales++;
      if (!first || when.day < first) first = when.day;
      const p = ((products[m] ||= {})[nameOf(cell('product', i)) || 'Other'] ||= { net: 0, sales: 0 });
      p.net += net; if (gross > 0) p.sales++;
    }
    return { ok: true, months, products, first, rows, missing: NAMES.filter(([k]) => at[k] === undefined).map(n => n[1]) };
  } catch (e) { return { ok: false, reason: `Couldn’t read your revenue sheet just now: ${sheetProblem(e)}.` }; }
}

// ---- Ad spend: the P&L's Meta ad spend line
async function readSpend() {
  try { return { ok: true, ...(await loadAdSpend()) }; }
  catch (e) { return { ok: false, reason: `Couldn’t read the P&L tab of your revenue sheet just now: ${sheetProblem(e)}.` }; }
}

// ---- New customers and their first 90 days: the Customer value ledger. Counts and sums only; a month under 5 customers gets no numbers.
async function readCustomers(from) {
  if (!makeIds()) return { ok: false, reason: NOT_SET_UP };
  try {
    if ((await adsQuery("SELECT to_regclass('ads_customers') AS t"))[0]?.t == null) return { ok: true, empty: true, by: {}, first: '' };
    const head = (await adsQuery('SELECT MIN(first_day) AS first FROM ads_customers'))[0], first = head?.first ? String(head.first instanceof Date ? head.first.toISOString() : head.first).slice(0, 10) : '';
    const rows = await adsQuery(`SELECT to_char(first_day, 'YYYY-MM') AS m, COUNT(*)::int AS n, COALESCE(SUM(v90), 0)::bigint AS s90 FROM ads_customers WHERE first_day >= $1 GROUP BY 1 ORDER BY 1`, [monthStart(from)]);
    return { ok: true, empty: !first, first, by: Object.fromEntries(rows.map(r => [r.m, { n: Number(r.n), s90: Number(r.s90) }])) };
  } catch (e) { return { ok: false, reason: `Couldn’t read the customer ledger just now: ${dbReason(e)}.` }; }
}

// ---- By product: net per category over some months, anything under 5 sales folded into "Other"
function byProduct(products, months) {
  const all = new Map();
  for (const m of months) for (const [name, p] of Object.entries(products?.[m] || {})) { const x = all.get(name) || { net: 0, sales: 0 }; x.net += p.net; x.sales += p.sales; all.set(name, x); }
  const shown = [], other = { net: 0, sales: 0 };
  for (const [name, p] of all) { if (p.sales >= MIN_GROUP && name !== 'Other') shown.push({ name, ...p }); else { other.net += p.net; other.sales += p.sales; } }
  shown.sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
  if (other.sales || other.net) shown.push({ name: 'Other', ...other });
  const total = shown.reduce((t, p) => t + p.net, 0);
  return { total_cents: total, rows: shown.map(p => ({ name: p.name, net_cents: p.net, sales: p.sales, share: total > 0 ? Math.round((1000 * Math.max(0, p.net)) / total) / 10 : null })) };
}

// ---- Putting it together (pure): what the API sends
function assemble({ today, now, money, spend, customers }) {
  const months = monthsFor(today), thisMonth = monthOf(today), year = thisMonth.slice(0, 4);
  const rows = months.map(m => {
    const mo = money.ok ? (money.first && monthEnd(m) < money.first ? null : (money.months[m] || { gross: 0, refunds: 0, fees: 0, sales: 0 })) : null;
    const money_in = mo && { gross_cents: mo.gross, refunds_cents: mo.refunds, fees_cents: mo.fees, net_cents: mo.gross - mo.refunds - mo.fees, sales: mo.sales };
    const sp = spend.ok && spend.recorded.has(m) ? spend.cents[m] || 0 : null;
    const after = money_in && sp != null ? money_in.net_cents - sp : null;
    const eligible = addDays(monthEnd(m), 90) <= today;
    let nc = { status: 'unavailable' }, cost = { status: 'unavailable' }, v90 = { status: 'unavailable' };
    if (customers.ok) {
      const c = customers.by[m] || { n: 0, s90: 0 };
      if (customers.empty || (customers.first && monthEnd(m) < customers.first)) nc = cost = v90 = { status: 'before' };
      else if (c.n < MIN_GROUP) { nc = { status: 'few', text: 'fewer than 5' }; cost = { status: 'few' }; v90 = { status: 'few' }; }
      else {
        nc = { status: 'ok', n: c.n };
        cost = sp == null ? { status: 'no_spend' } : sp > 0 ? { status: 'ok', cents: Math.round(sp / c.n) } : { status: 'no_spend' };
        v90 = eligible ? { status: 'ok', avg_cents: Math.round(c.s90 / c.n), customers: c.n, s90: c.s90 } : { status: 'early', text: 'not old enough yet' };
      }
    }
    return { month: m, label: label(m), now: m === thisMonth, money: money_in, spend_cents: sp, after_cents: after, back_per_dollar: money_in && sp > 0 ? ratio(money_in.net_cents, sp) : null, new_customers: nc, cost_per_new: cost, value_90: v90.status === 'ok' ? { status: 'ok', avg_cents: v90.avg_cents } : v90, _v90: v90 };
  });
  // the average new customer after 90 days: over the cohorts old enough, only those with 5 or more people (a small month is never added in, so it can't be worked out from the total)
  const old = rows.filter(r => r._v90.status === 'ok'), people = old.reduce((t, r) => t + r._v90.customers, 0), sum = old.reduce((t, r) => t + r._v90.s90, 0);
  rows.forEach(r => delete r._v90);
  const value90 = !customers.ok ? { status: 'unavailable' } : people >= MIN_GROUP ? { status: 'ok', avg_cents: Math.round(sum / people), customers: people, months: old.length } : { status: 'early', text: 'no month is old enough yet with 5 or more new customers' };
  const both = rows.filter(r => r.after_cents != null), ytdRows = both.filter(r => r.month.startsWith(year) && r.month <= thisMonth);
  const sumOf = (list, f) => list.reduce((t, r) => t + f(r), 0);
  const ytd = { months: ytdRows.length, net_cents: sumOf(ytdRows, r => r.money.net_cents), spend_cents: sumOf(ytdRows, r => r.spend_cents), after_cents: sumOf(ytdRows, r => r.after_cents), back_per_dollar: null,
    left_out: rows.filter(r => r.month.startsWith(year) && r.month <= thisMonth && r.after_cents == null).length };
  ytd.back_per_dollar = ytd.spend_cents > 0 ? ratio(ytd.net_cents, ytd.spend_cents) : null;
  const cur = rows[rows.length - 1], prev = rows[rows.length - 2], past = rows.slice(0, -1).filter(r => r.after_cents != null);
  const strip = { this_month: { label: cur.label, after_cents: cur.after_cents }, last_month: { label: prev.label, after_cents: prev.after_cents },
    average: { months: past.length, after_cents: past.length ? Math.round(sumOf(past, r => r.after_cents) / past.length) : null }, aim: AIM, return_line: RETURN_LINE };
  const last3 = rows.slice(-3).map(r => r.month), thisYear = rows.filter(r => r.month.startsWith(year)).map(r => r.month);
  const products = money.ok ? { last3: { label: `${label(last3[0])} to ${label(last3[2])}`, ...byProduct(money.products, last3) }, ytd: { label: `January to ${label(thisMonth)}`, ...byProduct(money.products, thisYear) } } : null;

  const notes = [];
  if (money.ok) {
    if (money.first) notes.push(`Sales are the Stripe and PayPal charges in your revenue sheet’s ${LEDGER_TAB} tab. The first one in it is ${new Date(`${money.first}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}: sales before the sheet’s backfill may be missing, and earlier months show “not in the sheet” rather than $0.`);
    else notes.push(`Your revenue sheet’s ${LEDGER_TAB} tab has no sales in it yet.`);
    if (money.missing.length) notes.push(`The ${LEDGER_TAB} tab has no “${money.missing.join('”, “')}” column, so ${money.missing.map(m => m.toLowerCase()).join(' and ')} could not be taken off: the money in may read too high${money.missing.includes('Product') ? ', and every sale shows as “Other”' : ''}.`);
  }
  if (spend.ok) {
    const none = rows.filter(r => r.spend_cents == null).map(r => r.label);
    if (none.length) notes.push(`Meta ad spend is not recorded in the P&L tab for ${none.length === 1 ? none[0] : `${none.length} of these months (${none.join(', ')})`}, so ${none.length === 1 ? 'that month has' : 'those months have'} no “after ad costs” figure and ${none.length === 1 ? 'is' : 'are'} left out of the averages and the year to date. It is not counted as $0.`);
  }
  notes.push('Ad spend is Meta only (the P&L tab’s Meta ad spend line). Nothing for any other ad platform is included.');
  notes.push('“After ad costs” is net sales (what customers paid, minus refunds, minus payment fees) minus Meta ad spend. It is before teacher payouts, taxes, salaries and every other cost. Finance’s own “Revenue after ads” above comes from the sheet’s P&L tab; this is worked out again from the sales themselves, so the two can differ a little. Finance’s “Operating profit” is the one that takes expenses off.');
  notes.push('A refund counts in the month of the sale it belongs to (the sheet has one date per row), and the return per $1 uses all sales, not only the ones an ad brought.');
  notes.push('New customers come from the Customer value ledger: a customer is counted in the month of their first paid purchase, and only sales with an email address in the sheet can be told apart as customers. A month with fewer than 5 new customers shows no number. The 90-day value is what a customer paid in their first 90 days, minus refunds (fees are not taken off), and is shown only once the whole month is 90 days old.');
  return { as_of: now.toISOString(), today, this_month: thisMonth, months: rows, strip, ytd, value_90: value90, products, notes,
    sources: { money: { ok: money.ok, reason: money.ok ? '' : money.reason }, spend: { ok: spend.ok, reason: spend.ok ? '' : spend.reason }, customers: { ok: customers.ok, empty: !!customers.empty, reason: customers.ok ? '' : customers.reason } } };
}

export async function afterAdCosts({ now = new Date() } = {}) {
  const today = nyDate(now), from = monthsFor(today)[0];
  const [money, spend0, customers] = await Promise.all([readMoney(), readSpend(), readCustomers(from)]);
  const spend = spend0.ok ? { ok: true, recorded: spend0.recorded, cents: spend0.cents } : spend0;
  return assemble({ today, now, money, spend, customers });
}
