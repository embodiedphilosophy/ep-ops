// Ads › Customer value: what a customer is worth over time, and which first campaign, source, product and way of buying brings valuable customers. The ledger and a read-only view (repeat buying: lib/ops/adsretention.js).
// (Not here yet, each on Jake's say-so: feeding this into the ads rules, emails to customers, next-best-offer, anything sent to Meta.)
//
// WHERE SALES COME FROM. PRIMARY: the "Transactions" tab of the EP Revenue & Metrics sheet (Make fills it from Stripe and PayPal; Stripe already covers SamCart, Circle and direct charges, and Kit Commerce). Read through the same
// Google helper that reads that sheet elsewhere, columns found BY HEADING (never by letter). When it can be read it is the ONLY source: Kit and Circle are not asked at all (their sales are inside it, so adding them would count
// every sale twice). Only if it has never been readable (no access, no tab, a needed heading missing) are Kit and Circle read, exactly as before. Once the sheet has been read, it stays the source (a bad hour at Google never
// switches sources back and forth); the page then says the sheet couldn't be read just now and keeps showing what was read. The moment the sheet is first read, the older Kit and Circle rows are DELETED and the customers worked
// out again from the sheet alone (they are only a copy of what Kit and Circle said, and can be read again): nothing is ever counted twice, not even for a moment of a half-finished pass.
// A sale's value is Gross minus Refunds (what the customer paid and kept; fees are ignored). Refunds >= Gross marks it refunded. Rows with neither a Stripe charge id nor a PayPal capture id are skipped and counted.
//
// PRIVACY IS THE POINT. A person is never stored. The ledger is keyed by an IDENTITY KEY: HMAC-SHA256 of the lower-cased, trimmed email address, with a server-side secret. The same secret scrambles each source's
// transaction id. No email, no name, no phone number and no free text from a purchase is ever stored, logged or returned. Per purchase only: the source (kit or circle), the scrambled transaction id, the date, the
// cents, the currency, EP's own product name, EP's own campaign tags (only tag-shaped text: anything else is treated as "no tag") and a refunded flag. The page and the API return only aggregates (counts, sums,
// percentages), and any group of fewer than 5 customers shows "fewer than 5 people" with no numbers. With no secret nothing is stored and the page says "Not set up" (fails closed).
// The secret: CUSTOMER_KEY_SECRET if it is set, else a key derived from OPS_SECRET (the one that already signs staff sessions) with its own purpose label, so the two are never the same key. A short fingerprint
// of the key is kept with the notes; if the secret ever changes, new sales are NOT read (old and new identities could not be matched), and the page says so.
//
// INGEST (read only; the sheet, or Kit and Circle as separate sources). Each run has one overall deadline (80 s; the routes allow 120) and a time limit on every request, reads a few pages at a time, saves every page's
// purchases before the next (upsert by source and scrambled transaction id: running it again changes nothing) and keeps the place to carry on from in ads_settings (key customers_state). A first backfill takes
// several runs. A finished pass starts again from the beginning about once a day, which also picks up refunds made since. A refund or cancellation sets the refunded flag (never deletes) and the purchase stops counting.
// A purchase counts only when it is paid (cents above zero), not refunded, in US dollars, and not a duplicate. Another currency is kept apart and left out of every dollar figure.
// DUPLICATES: if the same person has, in BOTH sources, purchases for the same amount on the same New York day, the larger source's purchases count and the other's are marked as duplicates (never summed). Conservative:
// two equal purchases inside ONE source are never merged.
import crypto from 'node:crypto';
import { readRange, colLetter, googleConfigured } from '../google.js';
import { adsQuery, dbReason } from './adsdb.js';
import { ensureAdsTables, peekRows, createRow, updateRow } from './adsstore.js';
import { kitConfigured, kitPurchasePages, kitProductNames, etDay } from '../kit.js';
import { circleConfigured } from '../circle.js';
import { circlePurchasePage, centsOf as circleCents, titleOf as circleTitle } from './circlepurchases.js';
import { readProblem, MIN_PURCHASES } from './insightsverify.js';
import { ENOUGH, RELIABILITY_TEXT } from './adslearned.js';
import { reasonOf } from './adshistory.js';
import { nyDate, addDays } from './adssync.js';
import { tagCounts } from './adsrealsales.js';

export const MIN_GROUP = MIN_PURCHASES;   // fewer customers than this in a group: no numbers (5, the same count the other Ads pages use for "too few to read")
export const GOOD_GROUP = ENOUGH.purchases;   // this many customers or more: "Enough to read" (15, ENOUGH.purchases reused as a count of customers); between the two: "Early sign"
export const WINDOWS = [30, 90, 180, 365];
const RUN_BUDGET_MS = 80000, GUARD_MS = 105000, FRESH_HOURS = 20, STATE_KEY = 'customers_state', LOCK_MS = 130000, MAX_ROWS_SHOWN = 40;
export const runBudgetMs = () => Number(process.env.ADS_CUSTOMERS_BUDGET_MS) || RUN_BUDGET_MS;
export const guardMs = () => Number(process.env.ADS_CUSTOMERS_GUARD_MS) || GUARD_MS;
const HOUR = 3600e3;
const nice = d => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const day10 = v => (v instanceof Date ? v.toISOString() : String(v || '')).slice(0, 10);   // a date column comes back as a Date or as text, depending on the database
export const NOT_SET_UP = 'Not set up: the private key that scrambles customer identities is missing (OPS_SECRET, or CUSTOMER_KEY_SECRET). Nothing is read or stored until it is there.';
const KEY_CHANGED = 'The private key that scrambles customer identities has changed since sales were first read, so new sales could not be matched with the old ones. Nothing new is being read, and nothing was changed. Ask Jacob before anything is done about it.';
// What staff can read about a failure: the first part of what went wrong, with any address, key, token or email taken out.
export const scrub = e => reasonOf(e).replace(/[^\s@()]+@[^\s@()]+/g, '(address)');

// ---- The identity key
const PURPOSE = 'ep-customer-identity-v1';
// → null when there is no secret; else { fingerprint, person(email), txn(source, id) }. Nothing here is ever printed or stored except the fingerprint (a short one-way mark of the key).
export function makeIds(env = process.env) {
  const secret = env.CUSTOMER_KEY_SECRET || env.OPS_SECRET;
  if (!secret) return null;
  const key = crypto.createHmac('sha256', secret).update(PURPOSE).digest(), mac = text => crypto.createHmac('sha256', key).update(text).digest('hex');
  return { fingerprint: mac('fingerprint').slice(0, 12), person: email => mac(`person|${String(email).trim().toLowerCase()}`), txn: (source, id) => mac(`txn|${source}|${String(id).trim()}`) };
}

// ---- What one purchase becomes in the ledger (no address, no name, no free text)
const TAG = /^[a-z0-9][a-z0-9._~+-]{0,79}$/;
export const tagOf = v => { const t = String(v ?? '').trim().toLowerCase(); return TAG.test(t) ? t : ''; };
export const nameOf = v => { const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120); return t && !t.includes('@') ? t : ''; };
const isoOf = v => { const d = new Date(v); return v && !Number.isNaN(+d) ? d.toISOString() : ''; };
const GONE = /refund|cancel|charge ?back/i;
const emailOk = e => typeof e === 'string' && /^[^\s@]+@[^\s@]+$/.test(e.trim());
// → { row } or { skip: 'no_email' | 'no_time' | 'failed' }
export function fromKit(p, names, ids) {
  const status = String(p.status || '');
  if (/fail/i.test(status)) return { skip: 'failed' };
  const at = isoOf(p.transaction_time || p.created_at), email = p.email_address || p.subscriber?.email_address || p.email;
  if (!at) return { skip: 'no_time' };
  if (!emailOk(email)) return { skip: 'no_email' };
  const line = Array.isArray(p.products) && p.products.length ? p.products[0] : {}, cents = Math.round(Number(p.total ?? p.subtotal) * 100) || 0;
  const product = nameOf(line.name || line.title || line.sku) || nameOf(names?.get(String(line.pid ?? line.id ?? ''))) || 'Other';
  return { row: { source: 'kit', txn_key: ids.txn('kit', p.transaction_id || p.id || `none|${String(email).trim().toLowerCase()}|${at}|${cents}`), identity_key: ids.person(email), at, day: etDay(at), cents,
    currency: String(p.currency || 'USD').trim().toUpperCase().slice(0, 8) || 'USD', product, gateway: '', channel: '',
    utm_campaign: tagOf(p.utm_campaign || p.utm?.campaign), utm_source: tagOf(p.utm_source || p.utm?.source), utm_medium: tagOf(p.utm_medium || p.utm?.medium), utm_content: tagOf(p.utm_content || p.utm?.content),
    refunded: GONE.test(status) } };
}
export function fromCircle(p, ids) {
  const status = String(p.status || '');
  if (/fail/i.test(status)) return { skip: 'failed' };
  const raw = p.created_at || p.purchased_at || p.transaction_time, at = isoOf(raw), email = p.member?.email || p.community_member?.email || p.user?.email || p.email;
  if (!at) return { skip: 'no_time' };
  if (!emailOk(email)) return { skip: 'no_email' };
  const cents = circleCents(p), utm = p.utm || p.utm_params || {};
  return { row: { source: 'circle', txn_key: ids.txn('circle', p.id ?? p.transaction_id ?? `none|${String(email).trim().toLowerCase()}|${at}|${cents}`), identity_key: ids.person(email), at, day: etDay(at), cents,
    currency: String(p.currency || 'USD').trim().toUpperCase().slice(0, 8) || 'USD', product: nameOf(circleTitle(p)) || 'Other', gateway: '', channel: '',
    utm_campaign: tagOf(p.utm_campaign || utm.campaign || utm.utm_campaign), utm_source: tagOf(p.utm_source || utm.source || utm.utm_source), utm_medium: tagOf(p.utm_medium || utm.medium || utm.utm_medium), utm_content: tagOf(p.utm_content || utm.content || utm.utm_content),
    refunded: GONE.test(status) } };
}

// ---- The revenue sheet's Transactions tab. Headings are found by name in the first rows, so moving, adding or shuffling columns changes nothing; the ledger keeps only what is listed at the top of this file.
export const LEDGER_TAB = 'Transactions';
export const METRICS_SHEET = () => process.env.METRICS_SHEET_ID || '1gK_02Szjd76AYEUCNcUHAXZtJZh5PYIwSpzrek4OSYs';   // the same sheet lib/ops/metrics.js reads
const HEAD_ROWS = 10, CHUNK_ROWS = () => Number(process.env.ADS_LEDGER_CHUNK) || 2000;
const NEEDED = [['date', 'Date'], ['gross', 'Gross'], ['refunds', 'Refunds'], ['email', 'Email'], ['stripe', 'Stripe Charge ID'], ['paypal', 'PayPal Capture ID']];   // without any of these the sheet can't be used
const USEFUL = [['gateway', 'Gateway'], ['product', 'Product'], ['channel', 'Channel'], ['source', 'Source'], ['campaign', 'Campaign']];   // without these the sales still count, only that grouping is empty
const heading = h => String(h ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
// → { row (1-based), at: { date: column index, ... }, width, lacking: [headings needed and missing], without: [useful headings missing] } or { lacking: [...every needed heading], row: 0 } when no row looks like the headings
export function findHeadings(values, names = [...NEEDED, ...USEFUL]) {   // names: [[key, heading]] to look for; the default is the ledger's own list (After ad costs asks for its own five)
  let best = null;
  (values || []).slice(0, HEAD_ROWS).forEach((r, i) => {
    const at = {}; (r || []).forEach((c, j) => { const k = names.find(([, label]) => heading(label) === heading(c)); if (k && at[k[0]] === undefined) at[k[0]] = j; });
    const hits = Object.keys(at).length;
    if (hits >= 2 && (!best || hits > best.hits)) best = { hits, row: i + 1, at, width: (r || []).length };
  });
  if (!best) return { row: 0, at: {}, width: 0, lacking: NEEDED.map(x => x[1]), without: [] };
  return { row: best.row, at: best.at, width: best.width, lacking: NEEDED.filter(([k]) => best.at[k] === undefined).map(x => x[1]), without: USEFUL.filter(([k]) => best.at[k] === undefined).map(x => x[1]) };
}
// "$1,234.50" → 123450 · "(12.00)" or "-12" → 0 (a negative is never a sale) · "" → 0. Refunds are read as a size, whatever sign they carry.
export const centsOfCell = (v, { size = false } = {}) => {
  const s = String(v ?? '').trim(), n = Number(s.replace(/[^0-9.]/g, ''));
  if (!s || !Number.isFinite(n)) return 0;
  return !size && (/^\(.*\)$/.test(s) || /^-|-\s*\$/.test(s)) ? 0 : Math.round(n * 100);
};
// A date as the sheet shows it: 2026-01-15, 2026-01-15 21:30, 1/15/2026, Jan 15, 2026, or a serial number → { day: 'YYYY-MM-DD', time }. Dates are taken as written (the sheet's own calendar day).
export function sheetDate(v) {
  const t = String(v ?? '').trim(), pad = n => String(n).padStart(2, '0');
  if (!t) return null;
  let y, m, d, tm = '', x;
  if ((x = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/))) { [y, m, d] = [+x[1], +x[2], +x[3]]; if (x[4]) tm = `${pad(x[4])}:${x[5]}:${x[6] || '00'}`; }
  else if ((x = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/))) { [y, m, d] = [+x[3], +x[1], +x[2]]; if (x[4]) tm = `${pad(x[4])}:${x[5]}:${x[6] || '00'}`; }
  else if (/^\d{5}(\.\d+)?$/.test(t)) { const z = new Date(Date.UTC(1899, 11, 30) + Number(t) * 864e5); [y, m, d] = [z.getUTCFullYear(), z.getUTCMonth() + 1, z.getUTCDate()]; }
  else { const z = new Date(t); if (Number.isNaN(+z)) return null; [y, m, d] = [z.getFullYear(), z.getMonth() + 1, z.getDate()]; }
  const check = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || y > 2100 || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return { day: `${y}-${pad(m)}-${pad(d)}`, time: tm };
}
const blankId = v => { const s = String(v ?? '').trim(); return /^[-—–]?$/.test(s) ? '' : s; };
const sourceTag = v => tagOf(String(v ?? '').trim().toLowerCase().replace(/^before tracking$/, 'before-tracking'));   // "Before tracking" is the sheet's own word for sales older than campaign tags
// One data row (an array of cells) → { row } for the ledger, { skip: 'no_id' | 'no_time' | 'no_email' } or { blank: true }. The Stripe customer id, the notes and any name are never looked at.
export function fromLedger(r, at, ids) {
  const cell = k => (at[k] === undefined ? '' : r[at[k]]);
  const stripe = blankId(cell('stripe')), paypal = blankId(cell('paypal')), email = cell('email'), when = sheetDate(cell('date'));
  if (!stripe && !paypal && !String(email ?? '').trim() && !when && !String(cell('gross') ?? '').trim()) return { blank: true };
  if (!stripe && !paypal) return { skip: 'no_id' };
  if (!when) return { skip: 'no_time' };
  if (!emailOk(email)) return { skip: 'no_email' };
  const gross = centsOfCell(cell('gross')), refunds = centsOfCell(cell('refunds'), { size: true }), gw = String(cell('gateway')).trim().toLowerCase();
  return { row: { source: 'ledger', txn_key: ids.txn(stripe ? 'stripe' : 'paypal', stripe || paypal), identity_key: ids.person(email), at: `${when.day}T${when.time || '17:00:00'}Z`, day: when.day,
    cents: Math.max(0, gross - refunds), currency: 'USD', product: nameOf(cell('product')) || 'Other', gateway: /^(stripe|paypal)$/.test(gw) ? gw : stripe ? 'stripe' : 'paypal', channel: nameOf(cell('channel')),
    utm_campaign: tagOf(cell('campaign')), utm_source: sourceTag(cell('source')), utm_medium: '', utm_content: '', refunded: gross > 0 && refunds >= gross } };
}

// ---- Saving purchases and working out customers. All set-based SQL: a page of 500 purchases is a handful of statements, never one per person.
const PCOLS = ['source', 'txn_key', 'identity_key', 'at', 'day', 'cents', 'currency', 'product', 'gateway', 'channel', 'utm_campaign', 'utm_source', 'utm_medium', 'utm_content', 'refunded'];
const CHANGEABLE = PCOLS.filter(c => c !== 'source' && c !== 'txn_key');
const counted = a => `${a}cents > 0 AND NOT ${a}refunded AND ${a}currency = 'USD'`;   // what counts: paid, not refunded, US dollars (a = a table prefix like 'p.')
export const COUNTED = counted('');
// → the identity keys whose rows were new or changed (an unchanged purchase is not touched, so reading everything again changes nothing)
export async function savePurchases(rows) {
  const uniq = new Map(rows.map(r => [`${r.source}|${r.txn_key}`, r])), list = [...uniq.values()], changed = new Set();
  await ensureAdsTables();
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100), params = [];
    const values = part.map(r => { const p = [`pur_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`, ...PCOLS.map(c => r[c])]; const at = params.length; params.push(...p); return `(${p.map((_, k) => `$${at + k + 1}`).join(', ')})`; });
    const got = await adsQuery(`INSERT INTO ads_purchases (id, ${PCOLS.map(c => `"${c}"`).join(', ')}) VALUES ${values.join(', ')} ON CONFLICT (source, txn_key) DO UPDATE SET ${CHANGEABLE.map(c => `"${c}" = EXCLUDED."${c}"`).join(', ')}, updated_at = now() WHERE (${CHANGEABLE.map(c => `ads_purchases."${c}"`).join(', ')}) IS DISTINCT FROM (${CHANGEABLE.map(c => `EXCLUDED."${c}"`).join(', ')}) RETURNING identity_key`, params);
    for (const g of got) changed.add(g.identity_key);
  }
  return [...changed];
}
// Mark duplicates, then work out each of these people's customer row again from their purchases (and drop a customer who has no counted purchase left).
export async function refreshCustomers(keys) {
  for (let i = 0; i < keys.length; i += 400) {
    const part = keys.slice(i, i + 400);
    await adsQuery(`WITH base AS (SELECT identity_key, "day", cents, (source || ':' || gateway) AS source FROM ads_purchases WHERE identity_key = ANY($1::text[]) AND ${COUNTED}),
      cnt AS (SELECT identity_key, "day", cents, source, COUNT(*) AS n FROM base GROUP BY 1, 2, 3, 4),
      multi AS (SELECT identity_key, "day", cents FROM cnt GROUP BY 1, 2, 3 HAVING COUNT(*) > 1),
      prim AS (SELECT DISTINCT ON (c.identity_key, c."day", c.cents) c.identity_key, c."day", c.cents, c.source FROM cnt c JOIN multi m ON m.identity_key = c.identity_key AND m."day" = c."day" AND m.cents = c.cents ORDER BY c.identity_key, c."day", c.cents, c.n DESC, c.source DESC),
      want AS (SELECT p.id, (${counted('p.')} AND EXISTS (SELECT 1 FROM prim r WHERE r.identity_key = p.identity_key AND r."day" = p."day" AND r.cents = p.cents AND r.source <> (p.source || ':' || p.gateway))) AS d FROM ads_purchases p WHERE p.identity_key = ANY($1::text[]))
      UPDATE ads_purchases p SET dup = want.d, updated_at = now() FROM want WHERE p.id = want.id AND p.dup <> want.d`, [part]);
    await adsQuery(`WITH c AS (SELECT * FROM ads_purchases WHERE identity_key = ANY($1::text[]) AND ${COUNTED} AND NOT dup),
      -- two purchases at the very same moment (a sheet only has the date): the larger one is the first, the same answer on every install (the key is a per-install hash)
      f AS (SELECT DISTINCT ON (identity_key) identity_key, "at" AS first_at, "day" AS first_day, source AS first_source, product AS first_product, channel AS first_channel, cents AS first_cents, utm_campaign, utm_source, utm_medium, utm_content FROM c ORDER BY identity_key, "at", source, cents DESC, txn_key),
      a AS (SELECT c.identity_key, COUNT(*) AS n, SUM(c.cents) AS total, MAX(c."day") AS last_day,
        COALESCE(SUM(c.cents) FILTER (WHERE c."day" - f.first_day <= 30), 0) AS v30, COALESCE(SUM(c.cents) FILTER (WHERE c."day" - f.first_day <= 90), 0) AS v90,
        COALESCE(SUM(c.cents) FILTER (WHERE c."day" - f.first_day <= 180), 0) AS v180, COALESCE(SUM(c.cents) FILTER (WHERE c."day" - f.first_day <= 365), 0) AS v365
        FROM c JOIN f ON f.identity_key = c.identity_key GROUP BY c.identity_key)
      INSERT INTO ads_customers (id, identity_key, first_at, first_day, first_source, first_product, first_channel, first_cents, first_utm_campaign, first_utm_source, first_utm_medium, first_utm_content, purchases, total_cents, last_day, v30, v90, v180, v365)
      SELECT 'cus_' || substr(md5(f.identity_key), 1, 12), f.identity_key, f.first_at, f.first_day, f.first_source, f.first_product, f.first_channel, f.first_cents, f.utm_campaign, f.utm_source, f.utm_medium, f.utm_content, a.n, a.total, a.last_day, a.v30, a.v90, a.v180, a.v365
      FROM f JOIN a ON a.identity_key = f.identity_key
      ON CONFLICT (identity_key) DO UPDATE SET first_at = EXCLUDED.first_at, first_day = EXCLUDED.first_day, first_source = EXCLUDED.first_source, first_product = EXCLUDED.first_product, first_channel = EXCLUDED.first_channel, first_cents = EXCLUDED.first_cents,
        first_utm_campaign = EXCLUDED.first_utm_campaign, first_utm_source = EXCLUDED.first_utm_source, first_utm_medium = EXCLUDED.first_utm_medium, first_utm_content = EXCLUDED.first_utm_content,
        purchases = EXCLUDED.purchases, total_cents = EXCLUDED.total_cents, last_day = EXCLUDED.last_day, v30 = EXCLUDED.v30, v90 = EXCLUDED.v90, v180 = EXCLUDED.v180, v365 = EXCLUDED.v365, updated_at = now()`, [part]);
    await adsQuery(`DELETE FROM ads_customers WHERE identity_key = ANY($1::text[]) AND NOT EXISTS (SELECT 1 FROM ads_purchases p WHERE p.identity_key = ads_customers.identity_key AND ${counted('p.')} AND NOT p.dup)`, [part]);
  }
}

// ---- The notes (where each source's reading has got to), kept small in ads_settings
const SRC = () => ({ reading: false, cursor: '', page: 1, path: '', per_page: 500, pages: 0, rows: 0, skipped: { no_email: 0, no_time: 0, failed: 0 }, pass_started: '', pass_done_at: '', first_pass_done_at: '', ok_at: '', note: '', unavailable: false, checked_at: '' });
const LED = () => ({ reading: false, row: 0, header_row: 0, pages: 0, rows: 0, skipped: { no_email: 0, no_time: 0, no_id: 0, same_id: 0 }, missing_useful: [], pass_started: '', pass_done_at: '', first_pass_done_at: '', ok_at: '', note: '', unavailable: false, checked_at: '', confirmed: false });
const DEFAULT_STATE = () => ({ fp: '', ledger: LED(), kit: SRC(), circle: SRC(), last_run_at: '', running_until: '', runs: 0 });
async function readState() {
  try { const r = (await peekRows('settings', { key: STATE_KEY }, { limit: 1 }))[0]; return r ? { id: r.id, ...DEFAULT_STATE(), ...r.value, ledger: { ...LED(), ...r.value.ledger, skipped: { ...LED().skipped, ...r.value.ledger?.skipped } }, kit: { ...SRC(), ...r.value.kit }, circle: { ...SRC(), ...r.value.circle } } : DEFAULT_STATE(); } catch { return DEFAULT_STATE(); }
}
async function saveState(st) {
  await ensureAdsTables();
  const { id, ...value } = st;
  if (id) await updateRow('settings', id, { value }); else { const r = await createRow('settings', { key: STATE_KEY, value, updated_by: 'customers' }); st.id = r.id; }
}
const ledgerDue = (s, nowMs) => s.reading || s.unavailable || !s.pass_done_at || nowMs - Date.parse(s.pass_done_at) > FRESH_HOURS * HOUR;   // a sheet that couldn't be read is tried again every run (it costs one small read)
const due = (s, nowMs) => s.reading || !(s.pass_done_at || s.checked_at) || nowMs - Date.parse(s.pass_done_at || s.checked_at) > FRESH_HOURS * HOUR;

// ---- One run: the daily job, "Read the sales now", and the first backfill (which is several runs)
async function readKit(st, ids, until, now, out, save) {
  const s = st.kit;
  if (!s.reading) Object.assign(s, { reading: true, cursor: '', pages: 0, rows: 0, skipped: { no_email: 0, no_time: 0, failed: 0 }, pass_started: now.toISOString(), note: '' });
  const names = await kitProductNames({ timeoutMs: Math.floor(Math.max(1500, Math.min(10000, until - Date.now()))) });
  while (until - Date.now() > 1500) {
    let r;
    try { r = await kitPurchasePages({ after: s.cursor, deadline: until, requestMs: 20000, perPage: s.per_page, maxPages: 2 }); }
    catch (e) { s.note = readProblem('Kit', 'purchases', e).replace(/ The other sources still work\.$/, ''); out.kit.note = s.note; await save(); return; }
    const rows = [];
    for (const p of r.purchases) { const x = fromKit(p, names, ids); if (x.row) rows.push(x.row); else s.skipped[x.skip]++; }
    if (rows.length) { const keys = await savePurchases(rows); await refreshCustomers(keys); out.changed += keys.length; }
    s.cursor = r.next; s.pages += r.pages; s.rows += r.purchases.length; out.kit.rows += r.purchases.length; out.kit.pages += r.pages;
    if (r.requestTimedOut) {
      if (s.per_page <= 50) { s.note = 'Kit took too long to answer, even with small pages. The next run will try again.'; out.kit.note = s.note; await save(); return; }
      s.per_page = Math.max(50, Math.floor(s.per_page / 2)); s.note = 'Kit was slow, so it is being read in smaller pages.';
    }
    if (r.done) { Object.assign(s, { reading: false, cursor: '', pass_done_at: now.toISOString(), first_pass_done_at: s.first_pass_done_at || now.toISOString(), ok_at: new Date().toISOString(), note: '' }); out.kit.done = true; await save(); return; }
    s.ok_at = new Date().toISOString(); await save();
    if (r.timedOut && !r.requestTimedOut) return;
  }
}
async function readCircle(st, ids, until, now, out, save) {
  const s = st.circle;
  if (!s.reading) Object.assign(s, { reading: true, page: 1, pages: 0, rows: 0, skipped: { no_email: 0, no_time: 0, failed: 0 }, pass_started: now.toISOString(), note: '', unavailable: false });
  while (until - Date.now() > 1500) {
    const r = await circlePurchasePage({ page: s.page, path: s.path, timeoutMs: Math.max(1, Math.floor(Math.min(20000, until - Date.now()))) });
    if (r.unavailable) { Object.assign(s, { reading: false, unavailable: true, checked_at: now.toISOString(), note: r.note }); out.circle.note = r.note; out.circle.unavailable = true; await save(); return; }
    if (!r.ok) { s.note = r.note.replace(/ The other sources still work\.$/, ''); out.circle.note = s.note; await save(); return; }
    s.path = r.path;
    const rows = [];
    for (const p of r.purchases) { const x = fromCircle(p, ids); if (x.row) rows.push(x.row); else s.skipped[x.skip]++; }
    if (rows.length) { const keys = await savePurchases(rows); await refreshCustomers(keys); out.changed += keys.length; }
    s.pages += 1; s.rows += r.purchases.length; out.circle.rows += r.purchases.length; out.circle.pages += 1; s.ok_at = new Date().toISOString();
    if (!r.next) { Object.assign(s, { reading: false, page: 1, pass_done_at: now.toISOString(), first_pass_done_at: s.first_pass_done_at || now.toISOString(), note: '', unavailable: false }); out.circle.done = true; await save(); return; }
    s.page = r.next; await save();
  }
}

// The sheet, in chunks of rows, a few per run. The whole table is read again every pass (a refund filled in later changes a row; an unchanged row is not touched). Never throws.
export const within = (promise, ms) => { let timer; const stop = new Promise((_, no) => { timer = setTimeout(() => no(new Error('Google took too long to answer')), Math.max(1000, ms)); }); return Promise.race([promise, stop]).finally(() => clearTimeout(timer)); };
export const sheetProblem = e => {
  const m = scrub(e);
  return /\b403\b|permission|forbidden/i.test(m) ? 'the revenue sheet isn’t shared with the dashboard' : /\b400\b|\b404\b|parse range|not found|no tab/i.test(m) ? `the revenue sheet has no “${LEDGER_TAB}” tab` : `Google didn’t answer (${m || 'no reason given'})`;
};
async function readLedger(st, ids, until, now, out, save) {
  const s = st.ledger, sheet = METRICS_SHEET(), fail = (note, unavailable) => { Object.assign(s, { reading: unavailable ? false : s.reading, unavailable, checked_at: now.toISOString(), note }); out.ledger.note = note; out.ledger.unavailable = unavailable; return save(); };
  let head;
  try { head = findHeadings(await within(readRange(sheet, `'${LEDGER_TAB}'!A1:AZ${HEAD_ROWS}`, { fresh: true }), Math.min(25000, until - Date.now()))); }
  catch (e) { return fail(`Couldn’t read your revenue sheet just now: ${sheetProblem(e)}.${s.confirmed ? ' What was read before is still shown.' : ' Sales come from Kit and Circle instead.'}`, true); }
  if (head.lacking.length) {
    const quoted = head.lacking.map(h => `“${h}”`).join(', ');
    return fail(head.row ? `Your revenue sheet’s ${LEDGER_TAB} tab has no ${head.lacking.length === 1 ? 'column headed' : 'columns headed'} ${quoted}, so its sales can’t be read.${s.confirmed ? ' What was read before is still shown.' : ' Sales come from Kit and Circle instead.'}` : `Couldn’t find the column headings (${quoted} and so on) in the first rows of your revenue sheet’s ${LEDGER_TAB} tab, so its sales can’t be read.${s.confirmed ? ' What was read before is still shown.' : ' Sales come from Kit and Circle instead.'}`, true);
  }
  if (!s.reading || s.header_row !== head.row) Object.assign(s, { reading: true, row: head.row + 1, header_row: head.row, pages: 0, rows: 0, skipped: { no_email: 0, no_time: 0, no_id: 0, same_id: 0 }, pass_started: now.toISOString() });
  Object.assign(s, { unavailable: false, note: '', missing_useful: head.without });
  const last = colLetter(head.width - 1);
  while (until - Date.now() > 1500) {
    const size = CHUNK_ROWS(), from = s.row;
    let values;
    try { values = await within(readRange(sheet, `'${LEDGER_TAB}'!A${from}:${last}${from + size - 1}`, { fresh: true }), Math.min(25000, until - Date.now())); }
    catch (e) { s.note = `Couldn’t read the next part of your revenue sheet just now: ${sheetProblem(e)}. The next run carries on.`; out.ledger.note = s.note; await save(); return; }
    if (!s.confirmed) {
      if (!values.some(r => r.length)) return fail(`Your revenue sheet’s ${LEDGER_TAB} tab has no sales in it yet. Sales come from Kit and Circle instead.`, true);
      await ensureAdsTables();
      await adsQuery("DELETE FROM ads_purchases WHERE source <> 'ledger'");   // Kit and Circle's copies: the sheet already holds those sales, so they must not be counted a second time
      await adsQuery('DELETE FROM ads_customers');
      s.confirmed = true; await save();
    }
    const rows = [], seen = new Set();
    for (const r of values) {
      const x = fromLedger(r || [], head.at, ids);
      if (x.blank) continue;
      s.rows += 1; out.ledger.rows += 1;
      if (!x.row) { s.skipped[x.skip]++; continue; }
      if (seen.has(x.row.txn_key)) { s.skipped.same_id++; continue; }
      seen.add(x.row.txn_key); rows.push(x.row);
    }
    if (rows.length) { const keys = await savePurchases(rows); await refreshCustomers(keys); out.changed += keys.length; }
    s.pages += 1; out.ledger.pages += 1; s.ok_at = new Date().toISOString();
    if (values.length < size) { Object.assign(s, { reading: false, row: 0, pass_done_at: now.toISOString(), first_pass_done_at: s.first_pass_done_at || now.toISOString() }); out.ledger.done = true; await save(); return; }
    s.row = from + size; await save();
  }
}

// preview: asks nothing and keeps nothing (no request to Kit or Circle, no table). live: the route's window on what has been done so far (for the "answer anyway" guard).
export async function runCustomers({ preview = false, now = new Date(), live = {} } = {}) {
  const out = { preview, ok: true, ledger: { connected: googleConfigured(), rows: 0, pages: 0, done: false, unavailable: false, note: '' }, kit: { connected: kitConfigured(), rows: 0, pages: 0, done: false, note: '' }, circle: { connected: circleConfigured(), rows: 0, pages: 0, done: false, unavailable: false, note: '' }, changed: 0, note: '' };
  Object.assign(live, out);
  const ids = makeIds();
  if (!ids) return Object.assign(out, { ok: false, notSetUp: true, note: NOT_SET_UP });
  const st = await readState();
  if (preview) {
    const nowMs = now.getTime(), L = st.ledger, viaSheet = L.confirmed, wLed = out.ledger.connected && ledgerDue(L, nowMs);
    const say = (name, s, on) => !on ? `${name} isn’t connected, so nothing would be read from it.` : s.reading ? `${name}: would carry on from where the last read stopped (${s.rows.toLocaleString('en-US')} purchases so far in this pass).` : due(s, nowMs) ? `${name}: would start reading all purchases from the beginning, a few pages at a time.` : `${name}: read recently, so there is nothing to do yet.`;
    const sheet = !out.ledger.connected ? '' : L.reading ? `Revenue sheet: would carry on from where the last read stopped (${L.rows.toLocaleString('en-US')} sales rows so far in this pass).` : wLed ? (viaSheet ? 'Revenue sheet: would read the whole Transactions tab again.' : 'Revenue sheet: would be tried first, and Kit and Circle used only if it can’t be read.') : 'Revenue sheet: read recently, so there is nothing to do yet.';
    const kc = viaSheet ? ['Sales come from the revenue sheet, so Kit and Circle would not be asked.'] : [say('Kit', st.kit, out.kit.connected), say('Circle', st.circle, out.circle.connected)];
    return Object.assign(out, { note: [sheet, ...kc].filter(Boolean).join(' ') + ' Nothing was asked and nothing was kept.', would: { ledger: wLed, kit: !viaSheet && out.kit.connected && due(st.kit, nowMs), circle: !viaSheet && out.circle.connected && due(st.circle, nowMs) } });
  }
  if (st.fp && st.fp !== ids.fingerprint) return Object.assign(out, { ok: false, keyChanged: true, note: KEY_CHANGED });
  if (st.running_until && Date.parse(st.running_until) > now.getTime()) return Object.assign(out, { busy: true, note: 'A read is already going. Its progress is saved as it goes, so the page will catch up in a moment.' });
  const start = Date.now(), deadline = start + runBudgetMs();
  st.fp = ids.fingerprint; st.running_until = new Date(start + LOCK_MS).toISOString(); st.runs += 1; st.last_run_at = now.toISOString();
  const save = () => saveState(st);
  try {
    await save();
    if (out.ledger.connected && ledgerDue(st.ledger, now.getTime())) {
      try { await readLedger(st, ids, deadline, now, out, save); }
      catch (e) { const m = scrub(e); st.ledger.note = m; out.ledger.note = m; await save().catch(() => {}); }
      Object.assign(live, out);
    }
    const viaSheet = st.ledger.confirmed;   // the sheet is the one source once it has been read: Kit and Circle are not asked
    const todo = viaSheet ? [] : [['kit', out.kit.connected && due(st.kit, now.getTime()), readKit], ['circle', out.circle.connected && due(st.circle, now.getTime()), readCircle]].filter(x => x[1]);
    for (let i = 0; i < todo.length; i++) {
      const until = todo.length - i > 1 ? Math.floor(Date.now() + (deadline - Date.now()) * 0.55) : deadline;   // when both are waiting, each gets its share, so a long Kit pass never starves Circle
      try { await todo[i][2](st, ids, until, now, out, save); }
      catch (e) { const m = scrub(e); st[todo[i][0]].note = m; out[todo[i][0]].note = m; await save().catch(() => {}); }
      Object.assign(live, out);
    }
    if (!out.kit.connected) out.kit.note = 'Kit isn’t connected.';
    if (!out.circle.connected) out.circle.note = out.circle.note || 'Circle isn’t connected.';
    const parts = [];
    if (out.ledger.connected) {
      const o = out.ledger, s = st.ledger;
      if (o.note) parts.push(o.note);
      else if (o.done) parts.push(`Revenue sheet: all sales read (${o.rows.toLocaleString('en-US')} rows this run).`);
      else if (o.rows) parts.push(`Revenue sheet: ${s.rows.toLocaleString('en-US')} sales rows read so far in this pass. The next run carries on.`);
      else if (s.confirmed) parts.push('Revenue sheet: read recently.');
    }
    if (!viaSheet) for (const [name, o, s] of [['Kit', out.kit, st.kit], ['Circle', out.circle, st.circle]]) {
      if (!o.connected) continue;
      if (o.note) parts.push(o.note);
      else if (o.done) parts.push(`${name}: all purchases read (${o.rows.toLocaleString('en-US')} this run).`);
      else if (o.rows) parts.push(`${name}: ${s.rows.toLocaleString('en-US')} purchases read so far in this pass. The next run carries on.`);
      else if (!due(s, now.getTime()) || (!s.reading && s.pass_done_at)) parts.push(`${name}: read recently.`);
    }
    out.note = parts.join(' ') || 'Nothing new to read right now.';
    st.note = out.note;
  } catch (e) { out.ok = false; out.note = `The sales couldn’t be read just now (${scrub(e) || 'no reason given'}).`; }
  finally { st.running_until = ''; try { await save(); } catch { /* the lock ends by itself */ } }
  return out;
}

// ---- What the page shows. Aggregates only; reading never makes a table.
const MEDIUM = "first_utm_source || '|' || first_utm_medium";
const DIM = { campaign: 'first_utm_campaign', medium: MEDIUM, product: 'first_product', channel: 'first_channel' };   // the channel grouping only exists when sales come from the revenue sheet
const sourceMedium = g => { const [src, med = ''] = g.split('|'); return src === 'before-tracking' && !med ? 'Before tracking' : med ? `${src || '(none)'} / ${med}` : src; };   // the ledger has a source but no medium: just the source
const labelOf = (dim, g) => dim === 'campaign' ? (g || 'No campaign tag') : dim === 'medium' ? (g === '|' ? 'No source or medium tag' : sourceMedium(g)) : dim === 'channel' ? (g || 'Not recorded') : (g || 'Other');
const tableThere = async name => (await adsQuery('SELECT to_regclass($1) AS t', [name]))[0]?.t != null;
async function groupRows(dim, today) {
  const d = WINDOWS.map(n => addDays(today, -n));
  const f = (i, extra = '') => `FILTER (WHERE first_day <= $${i}${extra})`;
  return (await adsQuery(`SELECT ${DIM[dim]} AS g, COUNT(*)::int AS n, SUM(first_cents)::bigint AS first_sum, SUM(total_cents)::bigint AS total_sum,
      COUNT(*) ${f(1)} AS e30, COALESCE(SUM(v30) ${f(1)}, 0)::bigint AS s30, COUNT(*) ${f(2)} AS e90, COALESCE(SUM(v90) ${f(2)}, 0)::bigint AS s90,
      COUNT(*) ${f(3)} AS e180, COALESCE(SUM(v180) ${f(3)}, 0)::bigint AS s180, COUNT(*) ${f(4)} AS e365, COALESCE(SUM(v365) ${f(4)}, 0)::bigint AS s365,
      COUNT(*) ${f(2, ' AND purchases >= 2')} AS rep
    FROM ads_customers GROUP BY 1 ORDER BY n DESC, g LIMIT 300`, d)).map(r => ({ ...r, n: Number(r.n), first_sum: Number(r.first_sum), total_sum: Number(r.total_sum), e30: Number(r.e30), s30: Number(r.s30), e90: Number(r.e90), s90: Number(r.s90), e180: Number(r.e180), s180: Number(r.s180), e365: Number(r.e365), s365: Number(r.s365), rep: Number(r.rep) }));
}
// One group as the page shows it. Fewer than MIN_GROUP customers: no numbers at all. A window (or the repeat rate) with fewer than MIN_GROUP people it could be judged on: "too early".
export function shapeGroup(dim, r) {
  const label = labelOf(dim, r.g), out = { key: r.g, label };
  if (r.n < MIN_GROUP) return { ...out, suppressed: true, text: 'fewer than 5 people' };
  const win = n => { const e = r[`e${n}`]; return e < MIN_GROUP ? { days: n, status: 'early', text: 'too early' } : { days: n, status: 'ok', eligible: e, avg_cents: Math.round(r[`s${n}`] / e) }; };
  const reliability = r.n >= GOOD_GROUP ? 'enough' : 'early';
  return { ...out, suppressed: false, customers: r.n, reliability, reliability_text: RELIABILITY_TEXT[reliability], first_avg_cents: Math.round(r.first_sum / r.n), windows: WINDOWS.map(win),
    repeat: r.e90 < MIN_GROUP ? { status: 'early', text: 'too early' } : { status: 'ok', eligible: r.e90, rate: Math.round(1000 * r.rep / r.e90) / 10 }, total_cents: r.total_sum, value_avg_cents: Math.round(r.total_sum / r.n) };
}
export async function customersView({ now = new Date() } = {}) {
  const ids = makeIds(), out = { key: { ok: !!ids, note: ids ? '' : NOT_SET_UP }, mode: 'kit_circle', mode_text: '', ledger: { connected: googleConfigured() }, kit: { connected: kitConfigured() }, circle: { connected: circleConfigured() }, exists: false, thresholds: { min_group: MIN_GROUP, enough: GOOD_GROUP }, windows: WINDOWS, notes: [], coverage: null, groups: null };
  if (!ids) return out;
  let there = false;
  try { there = await tableThere('ads_purchases'); } catch (e) { out.db = false; out.dbReason = dbReason(e); return out; }
  const state = await readState(), today = nyDate(now), L = state.ledger, viaSheet = L.confirmed;
  out.mode = viaSheet ? 'ledger' : 'kit_circle';
  out.mode_text = viaSheet ? 'Sales are read from your revenue sheet (Stripe and PayPal).' : 'Sales are read from Kit and Circle.';
  const srcs = [['kit', 'Kit', out.kit.connected, state.kit], ['circle', 'Circle', out.circle.connected, state.circle]];
  for (const [k, , on, s] of srcs) out[k] = { connected: on, reading: !!s.reading, rows: s.rows, pass_done: !!s.pass_done_at, first_pass_done: !!s.first_pass_done_at, unavailable: !!s.unavailable, note: s.note || '', ok_at: s.ok_at };
  out.ledger = { connected: out.ledger.connected, reading: !!L.reading, rows: L.rows, pass_done: !!L.pass_done_at, first_pass_done: !!L.first_pass_done_at, unavailable: !!L.unavailable, note: L.note || '', ok_at: L.ok_at };
  if (state.fp && state.fp !== ids.fingerprint) out.notes.push(KEY_CHANGED);
  if (!there || !(await tableThere('ads_customers'))) return out;
  const c = (await adsQuery("SELECT COUNT(*)::int AS n, MIN(first_day) AS first FROM ads_customers"))[0], p = (await adsQuery(`SELECT COUNT(*)::int AS n, MIN("day") AS first, COUNT(*) FILTER (WHERE refunded)::int AS refunded, COUNT(*) FILTER (WHERE currency <> 'USD')::int AS other_currency,
      COUNT(*) FILTER (WHERE dup)::int AS dup, COUNT(*) FILTER (WHERE cents = 0 AND NOT refunded)::int AS free FROM ads_purchases`))[0];
  if (!Number(p.n) && !state.runs) return out;
  out.exists = true;
  const active = viaSheet ? [['ledger', 'Revenue sheet', out.ledger.connected, L]] : srcs.filter(([, , on, s]) => on && !s.unavailable), importing = active.some(([, , , s]) => !s.first_pass_done_at);
  const last = (viaSheet ? [L.ok_at] : [state.kit.ok_at, state.circle.ok_at]).filter(Boolean).sort().pop() || '';
  const skipped = ['no_email', 'no_time'].reduce((t, k) => t + (viaSheet ? L.skipped?.[k] || 0 : (state.kit.skipped?.[k] || 0) + (state.circle.skipped?.[k] || 0)), 0);
  out.coverage = { from: day10(p.first), to: today, customers: Number(c.n), purchases: Number(p.n), last_read_at: last, importing, progress: { ledger: { reading: !!L.reading, rows: L.rows, pages: L.pages }, kit: { reading: !!state.kit.reading, rows: state.kit.rows, pages: state.kit.pages }, circle: { reading: !!state.circle.reading, rows: state.circle.rows, pages: state.circle.pages } } };
  const notes = out.notes, many = n => `${n.toLocaleString('en-US')} purchase${n === 1 ? '' : 's'}`;
  if (viaSheet) notes.push(`Sales before ${nice(day10(p.first))} are not in this: they are only as complete as your revenue sheet’s own backfill. Kit and Circle are not read separately, because Stripe already includes those sales.`);
  if (Number(p.refunded)) notes.push(`${Number(p.refunded)} refunded or cancelled purchase${Number(p.refunded) === 1 ? ' is' : 's are'} kept but not counted.`);
  if (Number(p.other_currency)) notes.push(`${Number(p.other_currency)} purchase${Number(p.other_currency) === 1 ? ' was' : 's were'} paid in a currency other than US dollars: kept apart and left out of every dollar figure.`);
  if (Number(p.dup)) notes.push(`${Number(p.dup)} purchase${Number(p.dup) === 1 ? ' looks' : 's look'} like the same sale shown in both ${viaSheet ? 'Stripe and PayPal' : 'Kit and Circle'} (same person, same amount, same day): counted once.`);
  if (Number(p.free)) notes.push(`${Number(p.free)} free purchase${Number(p.free) === 1 ? '' : 's'} (nothing paid) ${Number(p.free) === 1 ? 'is' : 'are'} not counted.`);
  if (viaSheet && L.skipped?.no_id) notes.push(`${many(L.skipped.no_id)} in the revenue sheet had neither a Stripe charge ID nor a PayPal capture ID, so ${L.skipped.no_id === 1 ? 'it is' : 'they are'} not counted.`);
  if (skipped) notes.push(`${skipped.toLocaleString('en-US')} purchase${skipped === 1 ? '' : 's'} had no email address or no date on them, so ${skipped === 1 ? 'it' : 'they'} can’t be linked to a customer.`);
  if (viaSheet && L.missing_useful?.length) notes.push(`Your revenue sheet has no ${L.missing_useful.map(h => `“${h}”`).join(', ')} column, so ${L.missing_useful.length === 1 ? 'that grouping shows' : 'those groupings show'} everyone together.`);
  if (viaSheet) { if (L.note) notes.push(L.note.endsWith('.') ? L.note : `${L.note}.`); }
  else { if (out.ledger.connected && L.note) notes.push(L.note.endsWith('.') ? L.note : `${L.note}.`); for (const [, name, on, s] of srcs) if (on && s.note) notes.push(s.note.endsWith('.') ? s.note : `${s.note}.`); }
  out.groups = {}; out.more = {};
  for (const dim of Object.keys(DIM).filter(d => d !== 'channel' || viaSheet)) { const rows = (await groupRows(dim, today)).map(r => shapeGroup(dim, r)); out.groups[dim] = rows.slice(0, MAX_ROWS_SHOWN); out.more[dim] = Math.max(0, rows.length - MAX_ROWS_SHOWN); }
  await addSpend(out.groups.campaign, importing);
  return out;
}
// Where a first-campaign tag belongs to ONE Ops campaign (the existing unique-tag rule, tagCounts from adsrealsales.js), set its synced spend beside its customers: plain numbers, no verdict.
async function addSpend(rows, importing) {
  try {
    const camps = await peekRows('campaigns', {}, { limit: 2000 });
    if (!camps.length) return;
    const tags = tagCounts(camps), by = new Map(camps.filter(c => c.meta_campaign_id && c.utm?.utm_campaign).map(c => [String(c.utm.utm_campaign).trim().toLowerCase(), c]));
    const hit = rows.filter(g => g.key && by.has(g.key));
    if (!hit.length) return;
    const ids = hit.filter(g => (tags.get(g.key) || 0) === 1).map(g => by.get(g.key).id);
    const spend = new Map();
    if (ids.length && await tableThere('ads_results')) for (const r of await adsQuery("SELECT campaign_id, SUM(spend_cents)::bigint AS spend FROM ads_results WHERE campaign_id = ANY($1::text[]) AND ad_id = '' AND adset_id <> '' GROUP BY campaign_id", [ids])) spend.set(r.campaign_id, Number(r.spend));
    for (const g of hit) {
      if (g.suppressed) continue;
      if ((tags.get(g.key) || 0) > 1) { g.spend = { matched: false, text: 'More than one Ops campaign uses this campaign tag, so its spend can’t be told apart.' }; continue; }
      const cents = spend.get(by.get(g.key).id) || 0, name = by.get(g.key).name;
      g.spend = { matched: true, campaign: name, spend_cents: cents, customers: g.customers, cost_per_customer_cents: !importing && cents > 0 ? Math.round(cents / g.customers) : null, value_per_customer_cents: g.value_avg_cents, partial: importing };
    }
  } catch { /* the spend is a side note: the table stands without it */ }
}
