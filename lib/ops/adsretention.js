// Ads › Customer value › Repeat buying: who comes back, and what they buy next. Worked out from the same stored ledger as the groups (ads_purchases and ads_customers: no person, only counts, sums and percentages).
// A "purchase day" is a New York calendar day with at least one counted purchase (several purchases on one day count once: they are usually one checkout). "Bought again" means a counted purchase on a LATER day than the
// first one. Rules, same as the groups page: a group of fewer than 5 customers shows "fewer than 5" and no numbers; a statement needs at least 15 customers behind it (GOOD_GROUP); no advice and no causes, only numbers.
import { adsQuery, dbReason } from './adsdb.js';
import { makeIds, NOT_SET_UP, MIN_GROUP, GOOD_GROUP, WINDOWS, COUNTED } from './adscustomers.js';
import { nyDate, addDays } from './adssync.js';

const MAX_COHORTS = 24, MAX_FIRSTS = 12;
const FEW = 'fewer than 5';
const num = n => Number(n).toLocaleString('en-US');
const usd = c => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const pct = (a, b) => Math.round(1000 * a / b) / 10;
const monthLabel = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthEnd = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
export const median = list => { const a = [...list].sort((x, y) => x - y), k = a.length >> 1; return a.length ? (a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2) : null; };

// One row per customer, from the stored purchases (a duplicate, a refund, a free or non-dollar purchase is not counted).
const CUST = `pp AS (SELECT identity_key, "day", "at", txn_key, product FROM ads_purchases WHERE ${COUNTED} AND NOT dup),
  nd AS (SELECT identity_key, COUNT(DISTINCT "day")::int AS days FROM pp GROUP BY 1),
  sec AS (SELECT DISTINCT ON (pp.identity_key) pp.identity_key, pp."day" AS second_day, pp.product AS second_product FROM pp JOIN ads_customers c ON c.identity_key = pp.identity_key WHERE pp."day" > c.first_day ORDER BY pp.identity_key, pp."day", pp."at", pp.txn_key),
  cust AS (SELECT c.first_day, c.first_product, c.total_cents, c.last_day, nd.days, sec.second_day, sec.second_product FROM ads_customers c JOIN nd ON nd.identity_key = c.identity_key LEFT JOIN sec ON sec.identity_key = c.identity_key)`;
const q = sql => `WITH ${CUST} ${sql}`;
const label = p => p || 'Other';

// Cohorts: each first-purchase month; the share who bought again within each window (only when the whole month is old enough), and the share buying again in the last 90 days.
export function shapeCohort(r, today) {
  const out = { month: r.m, label: monthLabel(r.m) };
  if (r.n < MIN_GROUP) return { ...out, suppressed: true, text: FEW };
  const end = monthEnd(r.m), cell = (days, count) => addDays(end, days) > today ? { days, status: 'early', text: 'not old enough yet' } : { days, status: 'ok', again: count, rate: pct(count, r.n) };
  return { ...out, suppressed: false, customers: r.n, windows: WINDOWS.map(w => cell(w, r[`r${w}`])), still: { ...cell(90, r.act), days: 90 } };
}
// The most common next purchase after each first product. Second products under 5 customers are folded into "Other"; a row under 5 says "fewer than 5".
export function shapeNext(rows) {
  const by = new Map();
  for (const r of rows) { const k = label(r.fp); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const out = [];
  for (const [first, list] of by) {
    const total = list.reduce((t, r) => t + r.n, 0);
    if (total < MIN_GROUP) continue;
    const shown = [], other = { n: 0, gaps: [] };
    let none = 0;
    for (const r of list) {
      if (r.sp === null) { none += r.n; continue; }
      const name = label(r.sp), gaps = (r.gaps || []).map(Number);
      if (r.n >= MIN_GROUP && name !== 'Other') shown.push({ name, n: r.n, gaps }); else { other.n += r.n; other.gaps.push(...gaps); }
    }
    shown.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    const row = (name, n, gaps, kind) => n < MIN_GROUP ? { name, kind, few: true, text: FEW } : { name, kind, few: false, customers: n, share: pct(n, total), median_gap_days: gaps ? median(gaps) : null };
    const seconds = shown.map(s => row(s.name, s.n, s.gaps, 'product'));
    if (other.n) seconds.push(row('Other', other.n, other.gaps, 'other'));
    if (none) seconds.push(row('Nothing yet (including people who bought only recently)', none, null, 'none'));
    out.push({ first, customers: total, rows: seconds });
  }
  out.sort((a, b) => b.customers - a.customers || a.first.localeCompare(b.first));
  return out;
}
const rung = k => k >= 4 ? '4 or more' : String(k);
export function shapeLadder(rows) { return rows.map(r => r.n < MIN_GROUP ? { days: r.k, label: rung(r.k), few: true, text: FEW } : { days: r.k, label: rung(r.k), few: false, customers: r.n, avg_cents: Math.round(r.total / r.n) }); }

// "What stands out": a few plain statements written by code from the numbers above. Only where at least 15 customers stand behind a figure. No advice, no causes.
export function standOut({ cohorts, next, ladder }) {
  const out = [], ok = cohorts.filter(c => !c.suppressed);
  const over = (w, key = 'windows') => ok.filter(c => (key === 'windows' ? c.windows.find(x => x.days === w) : c.still).status === 'ok');
  const sum = (list, f) => list.reduce((t, c) => t + f(c), 0);
  const again = WINDOWS.map(w => { const l = over(w), n = sum(l, c => c.customers), r = sum(l, c => c.windows.find(x => x.days === w).again); return { w, n, r }; }).filter(x => x.n >= GOOD_GROUP);
  if (again.length) out.push(`Of the customers whose first purchase was long enough ago, ${again.map(x => `${pct(x.r, x.n)}% bought again within ${x.w} days (${num(x.r)} of ${num(x.n)})`).join(', ')}.`);
  const sl = over(90, 'still'), sn = sum(sl, c => c.customers), sr = sum(sl, c => c.still.again);
  if (sn >= GOOD_GROUP) out.push(`${pct(sr, sn)}% of customers whose first purchase was at least 90 days ago (${num(sr)} of ${num(sn)}) bought something again in the last 90 days.`);
  const top = next.find(f => f.customers >= GOOD_GROUP);
  if (top) {
    const best = top.rows.find(r => r.kind === 'product' && !r.few), none = top.rows.find(r => r.kind === 'none' && !r.few);
    if (best) out.push(`After ${top.first}, the most common next purchase is ${best.name}: ${num(best.customers)} of ${num(top.customers)} customers (${best.share}%)${best.median_gap_days != null ? `, typically ${num(best.median_gap_days)} days later` : ''}.`);
    else if (none) out.push(`${num(none.customers)} of the ${num(top.customers)} customers who first bought ${top.first} (${none.share}%) have not bought anything else yet.`);
  }
  const one = ladder.find(l => l.days === 1 && !l.few && l.customers >= GOOD_GROUP), more = [...ladder].filter(l => l.days > 1 && !l.few && l.customers >= GOOD_GROUP).pop();
  if (one && more) out.push(`Customers who bought on ${more.days >= 4 ? '4 or more different days' : `${more.days} different days`} have spent ${usd(more.avg_cents)} on average so far (${num(more.customers)} customers), against ${usd(one.avg_cents)} for those who bought on one day (${num(one.customers)} customers).`);
  return out.slice(0, 5);
}

export async function retentionView({ now = new Date() } = {}) {
  const out = { key: { ok: !!makeIds(), note: makeIds() ? '' : NOT_SET_UP }, exists: false, thresholds: { min_group: MIN_GROUP, enough: GOOD_GROUP }, windows: WINDOWS, cohorts: [], cohort_more: 0, next: [], next_more: 0, ladder: [], stands: { list: [], note: '' } };
  if (!out.key.ok) return out;
  try { if ((await adsQuery("SELECT to_regclass('ads_customers') AS t"))[0]?.t == null) return out; } catch (e) { out.db = false; out.dbReason = dbReason(e); return out; }
  const today = nyDate(now), c = (await adsQuery('SELECT COUNT(*)::int AS n, MIN(first_day) AS first FROM ads_customers'))[0];
  if (!Number(c.n)) return out;
  out.exists = true; out.today = today; out.customers = Number(c.n); out.from = String(c.first instanceof Date ? c.first.toISOString() : c.first).slice(0, 10);
  const [w30, w90, w180, w365] = WINDOWS;
  const cohorts = await adsQuery(q(`SELECT to_char(first_day, 'YYYY-MM') AS m, COUNT(*)::int AS n,
      COUNT(*) FILTER (WHERE second_day IS NOT NULL AND second_day - first_day <= ${w30})::int AS r30, COUNT(*) FILTER (WHERE second_day IS NOT NULL AND second_day - first_day <= ${w90})::int AS r90,
      COUNT(*) FILTER (WHERE second_day IS NOT NULL AND second_day - first_day <= ${w180})::int AS r180, COUNT(*) FILTER (WHERE second_day IS NOT NULL AND second_day - first_day <= ${w365})::int AS r365,
      COUNT(*) FILTER (WHERE last_day >= $1 AND last_day > first_day)::int AS act FROM cust GROUP BY 1 ORDER BY 1 DESC`), [addDays(today, -90)]);
  out.cohorts = cohorts.slice(0, MAX_COHORTS).reverse().map(r => shapeCohort({ ...r, n: Number(r.n), r30: Number(r.r30), r90: Number(r.r90), r180: Number(r.r180), r365: Number(r.r365), act: Number(r.act) }, today));
  out.cohort_more = Math.max(0, cohorts.length - MAX_COHORTS);
  const pairs = await adsQuery(q('SELECT first_product AS fp, second_product AS sp, COUNT(*)::int AS n, array_agg(second_day - first_day ORDER BY second_day - first_day) AS gaps FROM cust GROUP BY 1, 2'));
  const next = shapeNext(pairs.map(r => ({ fp: r.fp, sp: r.sp, n: Number(r.n), gaps: r.sp === null ? null : r.gaps })));
  out.next = next.slice(0, MAX_FIRSTS); out.next_more = Math.max(0, next.length - MAX_FIRSTS);
  out.ladder = shapeLadder((await adsQuery(q('SELECT LEAST(days, 4)::int AS k, COUNT(*)::int AS n, SUM(total_cents)::bigint AS total FROM cust GROUP BY 1 ORDER BY 1'))).map(r => ({ k: Number(r.k), n: Number(r.n), total: Number(r.total) })));
  out.stands.list = standOut({ cohorts: out.cohorts, next: out.next, ladder: out.ladder });
  if (!out.stands.list.length) out.stands.note = `Not enough customers yet to say what stands out: a statement needs at least ${GOOD_GROUP} customers behind its figure. The numbers below are still right; they are just early.`;
  return out;
}
