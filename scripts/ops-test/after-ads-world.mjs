// The designed revenue sheet for Business › Finance › After ad costs (used by after-ads-api.mjs and after-ads.cjs): 14 months of sales on the "Transactions" tab, with fees, refunds, two main products, a PayPal row,
// sales with no email, a US-style date, and rows the page must ignore. Months are counted back from today, so the test is the same on any day. Every buyer is "sb.marker.<who>@example.invalid" with a made-up
// customer id and a note: none of that may appear anywhere in the app.
//   new customers by months ago (0 = this month): 6 8 3 5 7 0 9 5 4 6 5 5 6 7 (first purchase on the 3rd; this month the 1st)
//   refunded in full: c1x1 and c3x1 (their only purchase, so they are not customers: month 1 has 7 new customers, month 3 has 4, which is under 5)
//   refunded in part: c4x2 ($20 of $120)        PayPal: c1x2 and c7x1                 US-style date (M/D/YYYY): c9x1
// Hand-computed for THIS month (0 months ago), which does not depend on the day the test runs:
//   six customers on the 1st: three buy Meditation Pass $50 (fee $1.75 each), three Wisdom School $120 (fee $3.78 each); sales with no email: Meditation Pass $30 (fee $1.17) and two Retreat Deposits $20 (fee $0.88 each)
//   sales $580.00, refunds $0, fees 3 x 1.75 + 3 x 3.78 + 1.17 + 2 x 0.88 = $19.52, so net sales = $560.48 (56048 cents); 6 new customers
import { HEAD } from './ads-customers-ledger-world.mjs';
import { nyDate } from '../../lib/ops/adssync.js';

export const NEW_BY_MONTHS_AGO = [6, 8, 3, 5, 7, 0, 9, 5, 4, 6, 5, 5, 6, 7];
export const MARKERS = /sb[ .]marker|example\.invalid|SBMARKER|cus_|ch_|PPC_/i;
const shift = (m, n) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
export const monthAgo = k => shift(nyDate().slice(0, 7), -k);
const fee = (gross, gw) => (gw === 'PayPal' ? Math.round(gross * 3.49) + 49 : Math.round(gross * 2.9) + 30);   // dollars in, cents out

// A sale: who, date, gross in dollars, product, and the differences. fees in cents, refunds in dollars.
export function rows() {
  const out = [], add = x => out.push({ gw: 'Stripe', refunds: 0, email: true, ...x, fees: fee(x.gross, x.gw || 'Stripe') });
  NEW_BY_MONTHS_AGO.forEach((n, k) => {
    for (let j = 1; j <= n; j++) {
      const odd = j % 2 === 1, gross = odd ? 50 : 120, full = (k === 1 && j === 1) || (k === 3 && j === 1);
      add({ who: `c${k}x${j}`, date: `${monthAgo(k)}-${k === 0 ? '01' : '03'}`, gross, product: odd ? 'Meditation Pass' : 'Wisdom School', gw: (k === 1 && j === 2) || (k === 7 && j === 1) ? 'PayPal' : 'Stripe',
        refunds: full ? gross : k === 4 && j === 2 ? 20 : 0, usDate: k === 9 && j === 1 });
    }
    if (k >= 4 && n >= 2) add({ who: `c${k}x2`, date: `${monthAgo(k)}-23`, gross: 120, product: 'Wisdom School' });                  // again, 20 days later: inside 90 days
    if (k >= 8 && n >= 3) add({ who: `c${k}x3`, date: `${monthAgo(k - 3)}-10`, gross: 400, product: 'Sādhana School' });                // again, about 100 days later: outside 90 days
  });
  add({ who: 'none0a', date: `${monthAgo(0)}-01`, gross: 30, product: 'Meditation Pass', email: false });
  for (const w of ['none0b', 'none0c']) add({ who: w, date: `${monthAgo(0)}-01`, gross: 20, product: 'Retreat Deposit', email: false });
  add({ who: 'none1a', date: `${monthAgo(1)}-04`, gross: 20, product: 'Retreat Deposit', email: false });
  return out;
}

const money = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2 });
const us = d => { const [y, m, dd] = d.split('-'); return `${+m}/${+dd}/${y}`; };
// → the sheet's values: a title row, a note row, the headings (row 3), a row per sale, then rows the page must ignore (a bad date with money on it, and a total line)
export function sheet(list = rows()) {
  const body = list.map((x, i) => {
    const id = `${x.who}-${i}`, cells = { Date: x.usDate ? us(x.date) : x.date, Month: 'm', Gateway: x.gw, Gross: money(x.gross), Fees: money(x.fees / 100), Refunds: x.refunds ? money(x.refunds) : '', Net: '$0.01',
      Product: x.product, Channel: 'SamCart', Customer: `cus_SBMARKER${x.who}`, Notes: `Scoreboard Marker ${x.who} bought something`, Key: `k${i}`,
      'Stripe Charge ID': x.gw === 'Stripe' ? `ch_SBMARKER_${id}` : '', 'PayPal Capture ID': x.gw === 'PayPal' ? `PPC_SBMARKER_${id}` : '', Email: x.email ? `sb.marker.${x.who}@example.invalid` : '', Source: '', Campaign: '' };
    return HEAD.map(h => cells[h] ?? '');
  });
  const stray = [HEAD.map(h => ({ Date: 'not a date', Gross: '$77.00', Fees: '$1.00' })[h] ?? ''), HEAD.map(h => ({ Date: 'TOTAL', Gross: '$99,999.00', Fees: '$999.00', Product: 'Everything' })[h] ?? '')];
  return [['Transactions', ...Array(HEAD.length - 1).fill('')], ['A note about this tab, from the scoreboard flow'], HEAD, ...body, ...stray];
}

// ---- The oracle: the expected answer worked out from the rows alone, written from the spec and not from the code under test.
// today: 'YYYY-MM-DD'. spend(month) → cents or null (not recorded).
const dayOf = x => x.date, monthOfDay = d => d.slice(0, 7);
const addD = (d, n) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const endOf = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
export function expected({ today, spend, list = rows() }) {
  const thisMonth = monthOfDay(today), months = Array.from({ length: 13 }, (_, i) => shift(thisMonth, i - 12)), cents = x => Math.round(x * 100);
  const money_ = {}, prod = {};
  for (const x of list) {
    const m = monthOfDay(dayOf(x)), t = (money_[m] ||= { gross: 0, refunds: 0, fees: 0, sales: 0 });
    t.gross += cents(x.gross); t.refunds += cents(x.refunds); t.fees += x.fees; t.sales += x.gross > 0 ? 1 : 0;
    const p = ((prod[m] ||= {})[x.product] ||= { net: 0, sales: 0 });
    p.net += cents(x.gross) - cents(x.refunds) - x.fees; p.sales += x.gross > 0 ? 1 : 0;
  }
  // customers: a person with an email, counted from their first paid purchase that was not refunded in full
  const people = new Map();
  for (const x of list.filter(y => y.email && cents(y.gross) - cents(y.refunds) > 0).sort((a, b) => dayOf(a).localeCompare(dayOf(b)))) { if (!people.has(x.who)) people.set(x.who, []); people.get(x.who).push({ day: dayOf(x), c: cents(x.gross) - cents(x.refunds) }); }
  const cohort = {};
  for (const buys of people.values()) { const first = buys[0].day, m = monthOfDay(first), c = (cohort[m] ||= { n: 0, v90: 0 }); c.n++; c.v90 += buys.filter(b => (new Date(b.day) - new Date(first)) / 864e5 <= 90).reduce((s, b) => s + b.c, 0); }
  const out = months.map(m => {
    const mo = money_[m] || { gross: 0, refunds: 0, fees: 0, sales: 0 }, net = mo.gross - mo.refunds - mo.fees, sp = spend(m), c = cohort[m] || { n: 0, v90: 0 };
    return { month: m, ...mo, net, spend: sp, after: sp == null ? null : net - sp, back: sp ? Math.round((net / sp) * 100) / 100 : null,
      new: c.n >= 5 ? c.n : 'few', cost: c.n >= 5 && sp ? Math.round(sp / c.n) : null, old: addD(endOf(m), 90) <= today, v90: c.n >= 5 && addD(endOf(m), 90) <= today ? Math.round(c.v90 / c.n) : null, _c: c };
  });
  const year = thisMonth.slice(0, 4), both = out.filter(r => r.after != null), ytd = both.filter(r => r.month.startsWith(year));
  const eligible = out.filter(r => r.v90 != null), people90 = eligible.reduce((s, r) => s + r._c.n, 0), sum90 = eligible.reduce((s, r) => s + r._c.v90, 0);
  const share = (list_) => { const all = {}; for (const m of list_) for (const [n, p] of Object.entries(prod[m] || {})) { const a = (all[n] ||= { net: 0, sales: 0 }); a.net += p.net; a.sales += p.sales; }
    const shown = {}; for (const [n, p] of Object.entries(all)) { const key = p.sales >= 5 && n !== 'Other' ? n : 'Other'; const a = (shown[key] ||= { net: 0, sales: 0 }); a.net += p.net; a.sales += p.sales; }
    const total = Object.values(shown).reduce((s, p) => s + p.net, 0); return { total, shown: Object.fromEntries(Object.entries(shown).map(([n, p]) => [n, { ...p, share: Math.round((1000 * p.net) / total) / 10 }])) }; };
  const past = out.slice(0, -1).filter(r => r.after != null);
  return { months: out, ytd: { months: ytd.length, net: ytd.reduce((s, r) => s + r.net, 0), spend: ytd.reduce((s, r) => s + r.spend, 0), after: ytd.reduce((s, r) => s + r.after, 0) },
    strip: { this: out[12].after, last: out[11].after, avg: past.length ? Math.round(past.reduce((s, r) => s + r.after, 0) / past.length) : null, avgMonths: past.length },
    v90: people90 >= 5 ? { avg: Math.round(sum90 / people90), customers: people90 } : null, last3: share(months.slice(-3)), year: share(months.filter(m => m.startsWith(year))) };
}
