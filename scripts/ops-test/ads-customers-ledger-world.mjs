// The designed revenue sheet ("Transactions" tab) for Ads › Customer value: who bought what, when, and how. Used by ads-customers-ledger.mjs and ads-customers-api.mjs / ads-customers.cjs (phase `ledger`).
// Layout exactly as the real tab: row 1 a title, row 2 a note, row 3 the HEADINGS, data from row 4; A Date, B Month, C Gateway, D Gross, E Fees, F Refunds, G Net, H Product, I Channel, J Customer, K Notes, L Key,
// M Stripe Charge ID, N PayPal Capture ID, O Email, P Source, Q Campaign. Every buyer is "<who>.marker@example.invalid" with a made-up Stripe customer id and notes: none of that may appear anywhere in the app.
// Hand-computed figures are in the comments; ads-customers-ledger.mjs also compares everything with an independent oracle written from the specs alone.
import { addDays, nyDate } from '../../lib/ops/adssync.js';

export const HEAD = ['Date', 'Month', 'Gateway', 'Gross', 'Fees', 'Refunds', 'Net', 'Product', 'Channel', 'Customer', 'Notes', 'Key', 'Stripe Charge ID', 'PayPal Capture ID', 'Email', 'Source', 'Campaign'];
const money = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2 });

// A purchase: who, when (days ago, or a fixed 'YYYY-MM-DD'), the gross in dollars, and anything that differs from the defaults of its group.
const P = (who, when, gross, o = {}) => ({ who, when, gross, ...o });
const ALPHA = { src: 'meta', camp: 'alpha-2026', channel: 'SamCart', product: 'Meditation Pass' };
const OLD = { src: 'Before tracking', camp: '', channel: 'Stripe direct', product: 'Meditation Pass' };   // sales from before campaign tags
const LATER = (extra = {}) => ({ src: '', camp: '', channel: 'Stripe direct', ...extra });
const SPANDA = { product: 'Spanda Intensive' }, SADHANA = { product: 'Sādhana School' }, KALI = { product: 'Kali: the dark mother' };
const REF = { src: 'meta', camp: 'delta-2026', channel: 'Stripe direct', product: 'Refund Test Product' };

export const world = () => [
  // alpha-2026: 8 customers, SamCart, first product Meditation Pass, $50. a6 and a7 paid by PayPal. (Same days and amounts as the Kit and Circle world, so the same hand-computed figures hold: 30 days $380 / 7 = $54.29; 90 days $325 / 5 = $65.)
  P('a1', 400, 50, ALPHA), P('a1', 370, 30, LATER(SPANDA)), P('a1', 100, 100, { ...LATER(SADHANA), camp: 'beta-2026' }),
  P('a2', 300, 50, ALPHA), P('a2', 250, 20, LATER(SPANDA)),
  P('a3', 200, 50, ALPHA), P('a3', 20, 40, LATER({ product: 'Meditation Pass' })),
  P('a4', 150, 50, ALPHA),
  P('a5', 100, 50, ALPHA), P('a5', 60, 25, LATER(KALI)),
  P('a6', 60, 50, { ...ALPHA, gw: 'PayPal' }), P('a7', 40, 50, { ...ALPHA, gw: 'PayPal' }), P('a8', 10, 50, ALPHA),
  // before tracking, cohort March 2025 (6 customers): m1 again +20 days (Spanda), m2 +75 (Spanda), m3 +176 (Sādhana), m4 +339 (Spanda), m5 a second $10 the SAME day (not "again") and a purchase 10 days ago (Kali), m6 never.
  P('m1', '2025-03-05', 50, OLD), P('m1', '2025-03-25', 20, LATER(SPANDA)),
  P('m2', '2025-03-06', 50, OLD), P('m2', '2025-05-20', 20, LATER(SPANDA)),
  P('m3', '2025-03-07', 50, OLD), P('m3', '2025-08-30', 20, LATER(SADHANA)),
  P('m4', '2025-03-08', 50, OLD), P('m4', '2026-02-10', 20, LATER(SPANDA)),
  P('m5', '2025-03-09', 50, OLD), P('m5', '2025-03-09', 10, OLD), P('m5', 10, 15, LATER(KALI)),
  P('m6', '2025-03-10', 50, OLD),
  // cohort April 2025 (5): p1 again +10 (Spanda) and later (Sādhana), p2 +89 (Sādhana), p3..p5 never.
  P('p1', '2025-04-02', 50, OLD), P('p1', '2025-04-12', 20, LATER(SPANDA)), P('p1', '2025-06-01', 20, LATER(SADHANA)),
  P('p2', '2025-04-03', 50, OLD), P('p2', '2025-07-01', 30, LATER(SADHANA)),
  P('p3', '2025-04-04', 50, OLD), P('p4', '2025-04-05', 50, OLD), P('p5', '2025-04-06', 50, OLD),
  // cohort May 2025: 3 customers, fewer than 5 (q1 again +10, Spanda)
  P('q1', '2025-05-02', 50, OLD), P('q1', '2025-05-12', 20, LATER(SPANDA)), P('q2', '2025-05-03', 50, OLD), P('q3', '2025-05-04', 50, OLD),
  // cohort September 2025 (5): Wisdom School, first $100 then $30 three more times (L5's second is 31 days after the first, the others' 30). Each ends with 4 purchase days and $190.
  ...[['L1', 2, 2], ['L2', 3, 3], ['L3', 4, 4], ['L4', 5, 5], ['L5', 6, 7]].flatMap(([w, d, d2]) => [
    P(w, `2025-09-0${d}`, 100, { ...OLD, product: 'Wisdom School', channel: 'SamCart' }), P(w, `2025-10-0${d2}`, 30, LATER({ product: 'Wisdom School' })), P(w, `2025-12-0${d}`, 30, LATER({ product: 'Wisdom School' })), P(w, `2026-03-0${d}`, 30, LATER({ product: 'Wisdom School' }))]),
  // beta-2026: 6 customers, email, Circle, Spanda Intensive, $20 each, 120 100 80 60 40 20 days ago; b1 and b2 buy Sādhana School later.
  ...[120, 100, 80, 60, 40, 20].map((a, i) => P(`b${i + 1}`, a, 20, { src: 'email', camp: 'beta-2026', channel: 'Circle', product: 'Spanda Intensive' })),
  P('b1', 60, 25, LATER(SADHANA)), P('b2', 30, 25, LATER(SADHANA)),
  // before tracking, Kali, 5 customers; n1 buys Meditation Pass 90 days ago.
  ...[200, 150, 100, 60, 5].map((a, i) => P(`n${i + 1}`, a, 30, { ...OLD, product: 'Kali: the dark mother' })), P('n1', 90, 20, LATER({ product: 'Meditation Pass' })),
  // gamma-2026: 3 customers: too few to show
  ...['g1', 'g2', 'g3'].map(w => P(w, 50, 10, { src: 'ig', camp: 'gamma-2026', channel: 'SamCart', ...KALI })),
  // refunds and duplicates (delta-2026: 3 customers, epsilon-2026: 1)
  P('r1', 90, 50, { ...REF, refunds: 50 }),                       // fully refunded: not a customer
  P('r2', 80, 100, { ...REF, refunds: 40 }),                      // part refunded: counts $60
  P('r2', 70, 60, { ...REF, refunds: 60 }),                       // a later purchase fully refunded: kept, not counted
  P('r3', 60, 50, { ...REF, refunds: 50 }),                       // FIRST purchase refunded: the first counted is the one 30 days ago
  P('r3', 30, 20, REF),
  P('d1', 50, 45, REF), P('d1', 50, 45, { ...REF, gw: 'PayPal' }),   // the same sale on Stripe and PayPal: counted once
  P('d2', 40, 10, { ...REF, camp: 'epsilon-2026' }), P('d2', 40, 10, { ...REF, camp: 'epsilon-2026' }),   // two equal Stripe charges: both count
  P('f1', 70, 0, REF),                                            // free: not counted
  // rows that can't be used: no Stripe or PayPal id (2), no email (1), a date nobody can read (1)
  P('x1', 30, 10, { noId: true }), P('x2', 31, 10, { noId: true }), P('x3', 30, 10, { noEmail: true }), P('x4', 'not a date', 10, {}),
];

// → the sheet's values: title row, note row, headings (in `order`; `skip` drops some), then a row per purchase. `titleRows` is how many rows come before the headings.
export function sheet(list = world(), { order = HEAD, skip = [], titleRows = 2, today = nyDate() } = {}) {
  const day = w => typeof w === 'number' ? addDays(today, -w) : w;
  const cells = (x, i) => {
    const gw = x.gw || 'Stripe', id = `${x.who}-${i}`;
    return { Date: day(x.when), Month: 'month', Gateway: gw, Gross: money(x.gross), Fees: money(x.gross * 0.03 + 0.3), Refunds: x.refunds ? money(x.refunds) : '', Net: money(x.gross * 0.97 - 0.3 - (x.refunds || 0)),
      Product: x.product || 'Other', Channel: x.channel || '', Customer: `cus_MARKER${x.who}`, Notes: `Ledger Marker ${x.who} bought something`, Key: `key-${i}`,
      'Stripe Charge ID': x.noId ? '' : gw === 'Stripe' ? `ch_MARKER_${id}` : '', 'PayPal Capture ID': x.noId ? '' : gw === 'PayPal' ? `PPC_MARKER_${id}` : '', Email: x.noEmail ? '' : `${x.who}.marker@example.invalid`, Source: x.src || '', Campaign: x.camp || '' };
  };
  const cols = order.filter(h => !skip.includes(h));
  return [['Transactions', ...Array(cols.length - 1).fill('')], ['A note about this tab, from the ledger flow'], ...Array(titleRows - 2).fill(['']), cols, ...list.map((x, i) => cols.map(h => cells(x, i)[h] ?? ''))];
}
