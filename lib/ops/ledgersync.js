// Payments → the revenue sheet's Transactions tab (replaces the Make scenarios "Stripe → EP Ledger", "Circle Stripe →
// EP Ledger" and "PayPal Daily Sync → EP Ledger"). Make waited to be told about each charge; this asks instead, every
// 15 minutes: the last few days of charges and refunds from both Stripe accounts and of PayPal transactions, and adds
// whatever isn't on the sheet yet. A payment is matched by its id (Stripe charge id in column M, PayPal transaction id
// in column N), so nothing is added twice, a missed message can't lose a sale, and it can run beside Make safely.
// Rows are written exactly as Make wrote them (same columns, same category and channel rules, the same split of a
// combined Sādhana School + Sahṛdaya Upāya Circle charge into two rows), typed as a person would type them.
// Refunds: column F of the charge's row follows the charge's refunded amount (the second row of a split charge).
// A dry run (changes nothing) until LEDGER_SYNC=live and OPS_LIVE=1.
// Vercel: STRIPE_LEDGER_KEY (EP's Stripe account), STRIPE_CIRCLE_LEDGER_KEY (the Stripe account Circle's checkout
// pays into), both restricted keys that can only READ charges, refunds and balance transactions; PAYPAL_CLIENT_ID and
// PAYPAL_CLIENT_SECRET (a PayPal REST app with Transaction Search). A source whose keys are missing is skipped.
import { readRange, appendRows, writeCells } from '../google';
import { REVENUE_SHEET } from './ledgerkit';
import { jobsHere } from '../crongate';

const TAB = 'Transactions';
const STRIPE = () => (process.env.STRIPE_API_BASE || 'https://api.stripe.com').replace(/\/$/, '');
const PAYPAL = () => (process.env.PAYPAL_API_BASE || 'https://api-m.paypal.com').replace(/\/$/, '');
const SAMCART_APP = 'ca_37Xuh3dDZqKr2Dam1wbYgrIhkQWtYYyv';
const DAYS = 3;
export const isLive = () => process.env.LEDGER_SYNC === 'live' && jobsHere();
const has = (t, ...words) => words.some(w => t.includes(w));
const money = c => Math.round(c) / 100;   // cents → dollars, as Make's "/ 100"
const day = unix => new Date(unix * 1000).toISOString().slice(0, 10);
const row = cells => { const r = Array(15).fill(''); for (const [i, v] of Object.entries(cells)) r[i] = v ?? ''; return r; };

// ---- The Make rules ----
export function stripeCategory(text) {
  const t = String(text || '').toLowerCase();
  if (has(t, 'sadhana school', 'sādhana school')) return 'Sādhana School';
  if (has(t, 'navaratri', 'navarātri', 'swan song', 'resolution', 'retreat')) return 'Seasonal Intensive';
  if (has(t, 'teacher formation', 'sahṛdaya', 'slbt')) return 'YTT';
  if (has(t, 'meditation pass', 'meditation monday')) return 'Meditation Pass';
  if (has(t, 'wisdom school')) return 'Wisdom School';
  if (has(t, 'tarka')) return 'Tarka';
  return 'SLO';
}
export function circleCategory(text) {
  const t = String(text || '').toLowerCase();
  if (has(t, 'sahr', 'upāya', 'upaya', 'mentorship')) return 'SLO';
  if (has(t, 'sādhana', 'sadhana')) return 'Sādhana School';
  if (has(t, 'meditation pass')) return 'Meditation Pass';
  if (has(t, 'wisdom')) return 'Wisdom School';
  if (has(t, 'navar', 'haṃsa', 'hamsa')) return 'Seasonal Intensive';
  return 'Other';
}
export function paypalCategory(code, text) {
  const t = String(text || '').toLowerCase();
  if (String(code).includes('T0113')) return 'Wisdom School';
  const rules = [['yoga pass', 'Other'], ['monthly basic', 'Other'], ['monthly premium', 'Wisdom School'], ['sadhana school', 'Sādhana School'], ['sādhana school', 'Sādhana School'],
    ['navar', 'Seasonal Intensive'], ['swan song', 'Seasonal Intensive'], ['retreat', 'Seasonal Intensive'], ['resolution', 'Seasonal Intensive'], ['teacher formation', 'YTT'],
    ['meditation', 'Meditation Pass'], ['wisdom school', 'Wisdom School'], ['tarka', 'Tarka'], ['[print]', 'Tarka'], ['[pdf]', 'Tarka']];
  return (rules.find(([w]) => t.includes(w)) || [, 'SLO'])[1];
}
const counts = bt => bt && typeof bt === 'object' && bt.type !== 'payout' && bt.reporting_category !== 'financing_paydown';
const emailOf = c => String(c.billing_details?.email || c.receipt_email || '').toLowerCase();

// A charge from EP's Stripe → one row (A date, C gateway, D amount, E fee, F refunded, H category, I channel, J customer, K description, M id, O email)
export function stripeRows(c) {
  const text = c.metadata?.product_name_1 || c.description || '';
  return [row({ 0: day(c.created), 2: 'Stripe', 3: money(c.amount), 4: money(c.balance_transaction.fee), 5: money(c.amount_refunded), 7: stripeCategory(text),
    8: c.application === SAMCART_APP ? 'SamCart' : c.application ? 'Circle' : 'Stripe direct', 9: c.customer || '', 10: c.description || '', 12: c.id, 14: emailOf(c) })];
}
// A charge from Circle's Stripe → one row, or two for a combined Sādhana School + Sahṛdaya Upāya charge (SS share 1797/3097)
export function circleRows(c) {
  const desc = c.description || c.statement_descriptor || '', t = desc.toLowerCase(), base = { 0: day(c.created), 2: 'Stripe', 8: 'Circle', 9: c.customer || '', 12: c.id, 14: emailOf(c) };
  if (t.includes('upāya') && t.includes('sādhana school')) {
    const ss = Math.round(c.amount * 1797 / 3097) / 100, ssFee = Math.round(c.balance_transaction.fee * 1797 / 3097) / 100;
    return [row({ ...base, 3: ss, 4: ssFee, 5: 0, 7: 'Sādhana School', 10: `${desc} (combined: SS share)` }),
      row({ ...base, 3: Math.round((c.amount / 100 - ss) * 100) / 100, 4: Math.round((c.balance_transaction.fee / 100 - ssFee) * 100) / 100, 5: money(c.amount_refunded), 7: 'SLO', 10: `${desc} (combined: SU share)` })];
  }
  return [row({ ...base, 3: money(c.amount), 4: money(c.balance_transaction.fee), 5: money(c.amount_refunded), 7: circleCategory(desc), 10: desc })];
}
// A PayPal transaction → a row (sales, refunds and UScreen fees, as Make filtered them), or null
export function paypalRow(x) {
  const i = x.transaction_info || {}, code = i.transaction_event_code || '', amt = Number(i.transaction_amount?.value || 0);
  if (i.transaction_status !== 'S') return null;
  const sale = /^T00(02|03|06|07|11)$/.test(code) && amt > 0, other = /^T(0113|1107)$/.test(code);
  if (!sale && !other) return null;
  const items = (x.cart_info?.item_details || []).map(d => d.item_name).filter(Boolean);
  const title = items.length ? items.join(', ') : (i.transaction_subject || ''), t = title.toLowerCase();
  // T0113 is UScreen's partner fee: negative when charged, positive when handed back on a refund. Either way it is a fee, never a sale:
  // charged → Fees 1.08 (net −1.08); handed back → Fees −1.08 (net +1.08), so it doesn't show as gross income.
  return row({ 0: String(i.transaction_initiation_date || '').slice(0, 10), 2: 'PayPal', 3: amt < 0 || code === 'T0113' ? 0 : amt,
    4: code === 'T0113' ? -amt : code === 'T1107' ? 0 : Math.abs(Number(i.fee_amount?.value || 0)),
    5: code === 'T1107' ? Math.abs(amt) : 0, 7: paypalCategory(code, t),
    8: t.includes('membership:') || t.includes('collection:') || code === 'T0113' ? 'UScreen' : 'PayPal',
    9: x.payer_info?.email_address || '', 10: `${title} (${code})`, 13: i.transaction_id });
}

// ---- Reading the sources ----
async function stripeList(key, path, params) {
  const out = [];
  let after = '';
  for (let i = 0; i < 20; i++) {
    const q = new URLSearchParams({ ...params, limit: '100', ...(after && { starting_after: after }) });
    const res = await fetch(`${STRIPE()}${path}?${q}`, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(30000) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Stripe ${path}: ${res.status} ${j.error?.message || ''}`.trim());
    out.push(...(j.data || []));
    if (!j.has_more || !j.data?.length) break;
    after = j.data[j.data.length - 1].id;
  }
  return out;
}
const since = () => String(Math.floor(Date.now() / 1000) - DAYS * 86400);
const charges = key => stripeList(key, '/v1/charges', { 'created[gte]': since(), 'expand[]': 'data.balance_transaction' });
const refunds = key => stripeList(key, '/v1/refunds', { 'created[gte]': since(), 'expand[]': 'data.charge' });

async function paypalTransactions() {
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64');
  const t = await fetch(`${PAYPAL()}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials', cache: 'no-store' });
  const tok = (await t.json().catch(() => ({}))).access_token;
  if (!tok) throw new Error(`PayPal sign-in: ${t.status}`);
  const out = [], end = new Date(), start = new Date(Date.now() - DAYS * 864e5);
  for (let page = 1; page <= 10; page++) {
    const q = new URLSearchParams({ start_date: start.toISOString().replace(/\.\d+Z$/, 'Z'), end_date: end.toISOString().replace(/\.\d+Z$/, 'Z'), fields: 'all', page_size: '500', page: String(page) });
    const res = await fetch(`${PAYPAL()}/v1/reporting/transactions?${q}`, { headers: { Authorization: `Bearer ${tok}` }, cache: 'no-store', signal: AbortSignal.timeout(40000) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`PayPal transactions: ${res.status} ${j.message || ''}`.trim());
    out.push(...(j.transaction_details || []));
    if (!j.total_pages || page >= j.total_pages) break;
  }
  return out;
}

export function sources() {
  return [
    { name: 'Stripe', key: process.env.STRIPE_LEDGER_KEY, toRows: stripeRows },
    { name: 'Circle Stripe', key: process.env.STRIPE_CIRCLE_LEDGER_KEY, toRows: circleRows },
  ];
}
const paypalConfigured = () => !!(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET);

export async function sync({ dry = !isLive() } = {}) {
  const sheet = await readRange(REVENUE_SHEET(), `'${TAB}'!A1:Q`, { fresh: true });
  // Ids already on the sheet → the rows they're on (a split charge has two)
  const rowsById = new Map();
  sheet.forEach((r, i) => { for (const col of [12, 13]) { const id = String(r[col] || '').trim(); if (id) rowsById.set(id, [...(rowsById.get(id) || []), { n: i + 1, refunded: r[5], desc: r[10] || '' }]); } });
  const out = { dry, added: 0, refunds: 0, sources: {}, sample: [] };
  const add = [], cells = [];
  for (const s of sources()) {
    if (!s.key) { out.sources[s.name] = 'not set up'; continue; }
    try {
      let n = 0, r = 0;
      for (const c of await charges(s.key)) {
        if (c.status !== 'succeeded' || !counts(c.balance_transaction) || rowsById.has(c.id)) continue;
        for (const x of s.toRows(c)) { add.push(x); n++; }
        rowsById.set(c.id, []);
      }
      for (const f of await refunds(s.key)) {
        const c = f.charge && typeof f.charge === 'object' ? f.charge : null, on = c && rowsById.get(c.id);
        if (!on?.length) continue;   // not on the sheet yet: it's added above with its refund already in column F
        const target = on.find(x => /\(combined: SU share\)/.test(x.desc)) || on[0], want = money(c.amount_refunded);
        if (Number(String(target.refunded).replace(/[$,]/g, '')) !== want) { cells.push({ range: `'${TAB}'!F${target.n}`, value: want }); r++; }
      }
      out.sources[s.name] = `${n} new, ${r} refund${r === 1 ? '' : 's'}`;
    } catch (e) { out.sources[s.name] = `couldn’t read: ${e.message}`.slice(0, 200); }
  }
  if (paypalConfigured()) {
    try {
      let n = 0;
      for (const t of await paypalTransactions()) {
        const x = paypalRow(t);
        if (!x || rowsById.has(x[13])) continue;
        add.push(x); rowsById.set(x[13], []); n++;
      }
      out.sources.PayPal = `${n} new`;
    } catch (e) { out.sources.PayPal = `couldn’t read: ${e.message}`.slice(0, 200); }
  } else out.sources.PayPal = 'not set up';
  // Oldest first, as they happened
  add.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  out.added = add.length; out.refunds = cells.length;
  out.sample = add.slice(0, 5).map(r => ({ date: r[0], gateway: r[2], amount: r[3], category: r[7], channel: r[8] }));
  if (!dry) {
    if (add.length) await appendRows(REVENUE_SHEET(), `'${TAB}'!A1:O1`, add, { typed: true });
    if (cells.length) await writeCells(REVENUE_SHEET(), cells, { typed: true });
  }
  return out;
}
