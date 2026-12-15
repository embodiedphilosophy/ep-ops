// Ads › Customer value › Course funnels: for each pay-what-you-can course with an after-purchase offer, how many of the course's buyers also took the offer, and what a buyer is worth once both are counted.
// Worked out from the same stored ledger as the groups (ads_purchases: no person, only counts, sums and percentages). Same rules as the rest of Customer value: a group of fewer than 5 buyers shows "fewer than 5"
// and no numbers; no advice and no causes.
//
// HOW A FUNNEL IS READ. A course buyer is someone with a counted purchase whose product name matches the funnel's `course` pattern, on or after the funnel's `from` day (earlier buyers never saw the offer, so they
// would only water the rate down). Their first such purchase is "the course purchase". They "took the offer" when the same person (the same identity key) has a counted purchase matching `offer` from one day before
// to 14 days after it: the offer page holds its new-student price for 72 hours, but someone who comes back later at the usual price still came through the funnel. "At the new-student price" means the offer purchase's
// product name says New-Student (the Circle paywalls are named that way; see the ep-website funnel list, lib/learn/funnels.js).
// Each funnel is also split by the campaign tag on the COURSE purchase (the ad or email that sold the course), so a campaign's real value per buyer includes the upsell it led to.
// WHERE THE PURCHASES COME FROM. Not the main ledger: when that is the revenue sheet, its Product column is a category ("SLO", "Sādhana School"), so a course and its offer can't be told apart. Instead this file reads
// Kit (the course: the Kit product's name) and Circle (the offer: the paywall's name) itself, every day, and keeps ONLY the purchases whose product matches a funnel, in their own table (ads_funnel_purchases), apart
// from the ledger so nothing in Customer value is ever counted twice. Same identity key as the ledger (lib/ops/adscustomers.js makeIds), so the same person is the same key in both. READ ONLY on Kit and Circle.
// Each run reads a few pages and carries on from where it stopped (notes in ads_settings, key funnels_state); a finished pass starts again about once a day, which also picks up refunds.
// Courses paid through the website's own Stripe checkout (Jan 2027 test) aren't in Kit or Circle: the website keeps one anonymous row per
// paid checkout, with whether the offer was ticked in as an order bump (lib/ops/sitepurchasetags.js siteCourseCheckouts), and those rows are
// added to the funnel here (mergeCheckouts). The bump counts as taking the offer at the new-student price.
// The patterns below are deliberately loose (case, accents, "The"); if a name changes, change the pattern here.
import crypto from 'node:crypto';
import { adsQuery, dbReason } from './adsdb.js';
import { makeIds, NOT_SET_UP, MIN_GROUP, GOOD_GROUP, fromKit, fromCircle, scrub } from './adscustomers.js';
import { RELIABILITY_TEXT } from './adslearned.js';
import { ensureAdsTables, peekRows, createRow, updateRow } from './adsstore.js';
import { kitConfigured, kitPurchasePages, kitProductNames } from '../kit.js';
import { circleConfigured } from '../circle.js';
import { circlePurchasePage } from './circlepurchases.js';
import { siteCourseCheckouts } from './sitepurchasetags.js';

const TOOLKIT = "teacher.?s.? toolkit", ESOTERIC = 'esoteric bundle', FOUNDATIONS = 'foundations of yoga philosophy', BP = 'buddhist psychology certificate', YP = 'yoga philosophy certificate';
// key: the ep-website funnel key. course / offer: case-insensitive POSIX patterns (Postgres ~*). from: the first day the offer page was live for that course (New York).
export const FUNNELS = [
  { key: 'shiva-sutras', course: 'Śiva Sūtras', offerName: '30-Day Chakra Sādhanā', coursePat: '(ś|s|sh)iva s(ū|u)tras', offerPat: 'chakra s(ā|a)dhan', from: '2026-12-15' },
  { key: 'embodied-anatomy', course: 'Embodied Anatomy', offerName: 'The Yoga Teacher’s Toolkit', coursePat: 'embodied anatomy', offerPat: TOOLKIT, from: '2026-12-15' },
  { key: 'inner-saboteur', course: 'The Inner Saboteur', offerName: 'The Esoteric Bundle', coursePat: 'inner saboteur', offerPat: ESOTERIC, from: '2026-12-15' },
  { key: 'intro-to-sanskrit', course: 'Introduction to Sanskrit', offerName: 'Foundations of Yoga Philosophy', coursePat: 'sanskrit', offerPat: FOUNDATIONS, from: '2026-12-15' },
  { key: 'subtle-body-anatomy', course: 'Subtle Body Anatomy', offerName: 'The Yoga Teacher’s Toolkit', coursePat: 'subtle body anatomy', offerPat: TOOLKIT, from: '2026-12-15' },
  { key: 'subtle-alignment', course: 'Subtle Alignment', offerName: 'Foundations of Yoga Philosophy', coursePat: 'subtle alignment', offerPat: FOUNDATIONS, from: '2026-12-15' },
  { key: 'breath-mechanics', course: 'Breath Mechanics', offerName: 'The Yoga Teacher’s Toolkit', coursePat: 'breath mechanics', offerPat: TOOLKIT, from: '2026-12-15' },
  { key: 'dream-yoga', course: 'Dream Yoga', offerName: 'Buddhist Psychology certificate', coursePat: 'dream yoga', offerPat: BP, from: '2026-12-15' },
  { key: 'tibetan-book-of-the-dead', course: 'The Tibetan Book of the Dead', offerName: 'Buddhist Psychology certificate', coursePat: 'tibetan book of the dead', offerPat: BP, from: '2026-12-15' },
  { key: 'samkhya-karika-yoga-sutras', course: 'Sāṁkhyakārikā & the Yoga Sūtras', offerName: 'Yoga Philosophy certificate', coursePat: 's(ā|a)(ṁ|ṃ|m|n)khya', offerPat: YP, from: '2026-12-15' },
];
const NEW_STUDENT = 'new.?student';
// Does a product name belong to any funnel (its course or its offer)? The same patterns, in JavaScript.
const PATTERNS = FUNNELS.flatMap(f => [f.coursePat, f.offerPat]).map(p => new RegExp(p, 'i'));
export const inFunnel = name => !!name && PATTERNS.some(re => re.test(name));
const COUNTED = "cents > 0 AND NOT refunded AND currency = 'USD'";
const FEW = 'fewer than 5';
const pct = (a, b) => Math.round(1000 * a / b) / 10;

// One funnel's rows (one per course-purchase campaign tag) → what the page shows. Rows: { g, n, course_cents, took, at_new, offer_cents }.
export function shapeFunnel(f, rows) {
  const sum = k => rows.reduce((t, r) => t + Number(r[k] || 0), 0);
  const n = sum('n'), took = sum('took');
  const out = { key: f.key, course: f.course, offer: f.offerName, from: f.from };
  if (!n) return { ...out, empty: true, text: 'No buyers yet since this offer went live.' };
  if (n < MIN_GROUP) return { ...out, suppressed: true, text: FEW };
  const reliability = n >= GOOD_GROUP ? 'enough' : 'early', course = sum('course_cents'), offer = sum('offer_cents');
  const campaigns = rows.slice().sort((a, b) => b.n - a.n || String(a.g).localeCompare(String(b.g))).map(r => {
    const label = r.g || 'No campaign tag';
    if (r.n < MIN_GROUP) return { key: r.g, label, suppressed: true, text: FEW };
    return { key: r.g, label, suppressed: false, buyers: r.n, took: r.took, rate: pct(r.took, r.n), value_avg_cents: Math.round((Number(r.course_cents) + Number(r.offer_cents)) / r.n), course_avg_cents: Math.round(Number(r.course_cents) / r.n) };
  });
  return { ...out, suppressed: false, buyers: n, reliability, reliability_text: RELIABILITY_TEXT[reliability], took, rate: pct(took, n), at_new: sum('at_new'),
    course_cents: course, offer_cents: offer, course_avg_cents: Math.round(course / n), value_avg_cents: Math.round((course + offer) / n), campaigns };
}

const SQL = `WITH pp AS (SELECT identity_key, "at", cents, product, utm_campaign FROM ads_funnel_purchases WHERE ${COUNTED}),
  course AS (SELECT DISTINCT ON (identity_key) identity_key, "at", cents, utm_campaign FROM pp WHERE product ~* $1 AND "at" >= $3::date ORDER BY identity_key, "at"),
  offer AS (SELECT c.identity_key, SUM(p.cents)::bigint AS cents, BOOL_OR(p.product ~* '${NEW_STUDENT}') AS at_new FROM course c
    JOIN pp p ON p.identity_key = c.identity_key AND p.product ~* $2 AND p."at" >= c."at" - interval '1 day' AND p."at" <= c."at" + interval '14 days' GROUP BY 1)
  SELECT COALESCE(c.utm_campaign, '') AS g, COUNT(*)::int AS n, SUM(c.cents)::bigint AS course_cents, COUNT(o.identity_key)::int AS took,
    COUNT(*) FILTER (WHERE o.at_new)::int AS at_new, COALESCE(SUM(o.cents), 0)::bigint AS offer_cents
  FROM course c LEFT JOIN offer o ON o.identity_key = c.identity_key GROUP BY 1`;

// The website's checkout rows for one funnel, since its start day, added to the funnel's rows (by campaign tag). Pure.
export function mergeCheckouts(f, rows, checkouts) {
  const by = new Map(rows.map(r => [r.g, { ...r }]));
  for (const c of checkouts.filter(c => c.course === f.key && c.day >= f.from)) {
    const r = by.get(c.utm_campaign) || { g: c.utm_campaign, n: 0, course_cents: 0, took: 0, at_new: 0, offer_cents: 0 };
    r.n += 1; r.course_cents += c.course_cents;
    if (c.bump) { r.took += 1; r.at_new += 1; r.offer_cents += c.bump_cents; }
    by.set(c.utm_campaign, r);
  }
  return [...by.values()];
}

export async function funnelsView() {
  const out = { key: { ok: !!makeIds(), note: makeIds() ? '' : NOT_SET_UP }, exists: false, thresholds: { min_group: MIN_GROUP, enough: GOOD_GROUP }, funnels: [] };
  if (!out.key.ok) return out;
  try { if ((await adsQuery("SELECT to_regclass('ads_funnel_purchases') AS t"))[0]?.t == null) return out; } catch (e) { out.db = false; out.dbReason = dbReason(e); return out; }
  out.exists = true;
  const st = await readState();
  out.read = { kit: { connected: kitConfigured(), done_at: st.kit.pass_done_at, note: st.kit.note }, circle: { connected: circleConfigured(), done_at: st.circle.pass_done_at, note: st.circle.note, unavailable: !!st.circle.unavailable } };
  const first = FUNNELS.map(f => f.from).sort()[0], today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const site = await siteCourseCheckouts(first, today);
  out.read.site = { connected: site.connected, ok: site.ok, note: site.note, checkouts: site.rows.length };
  for (const f of FUNNELS) {
    const rows = (await adsQuery(SQL, [f.coursePat, f.offerPat, f.from])).map(r => ({ g: r.g, n: Number(r.n), course_cents: Number(r.course_cents), took: Number(r.took), at_new: Number(r.at_new), offer_cents: Number(r.offer_cents) }));
    out.funnels.push(shapeFunnel(f, mergeCheckouts(f, rows, site.rows)));
  }
  return out;
}

// ---- Reading Kit and Circle (the daily job, /api/ops/ads-funnels-sync)
const STATE_KEY = 'funnels_state', FRESH_HOURS = 20, HOUR = 3600e3, BUDGET_MS = 80000;
const SRC = () => ({ reading: false, cursor: '', page: 1, path: '', pass_done_at: '', rows: 0, kept: 0, note: '', unavailable: false });
async function readState() {
  try { const r = (await peekRows('settings', { key: STATE_KEY }, { limit: 1 }))[0]; return r ? { id: r.id, kit: { ...SRC(), ...r.value.kit }, circle: { ...SRC(), ...r.value.circle } } : { kit: SRC(), circle: SRC() }; } catch { return { kit: SRC(), circle: SRC() }; }
}
async function saveState(st) {
  const { id, ...value } = st;
  if (id) await updateRow('settings', id, { value }); else { const r = await createRow('settings', { key: STATE_KEY, value, updated_by: 'funnels' }); st.id = r.id; }
}
const due = (s, nowMs) => s.reading || !s.pass_done_at || nowMs - Date.parse(s.pass_done_at) > FRESH_HOURS * HOUR;
const COLS = ['source', 'txn_key', 'identity_key', 'at', 'day', 'cents', 'currency', 'product', 'utm_campaign', 'utm_source', 'utm_medium', 'utm_content', 'refunded'];
export async function saveFunnelPurchases(rows) {
  const list = [...new Map(rows.map(r => [`${r.source}|${r.txn_key}`, r])).values()];
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100), params = [];
    const values = part.map(r => { const p = [`fpu_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`, ...COLS.map(c => r[c])]; const at = params.length; params.push(...p); return `(${p.map((_, k) => `$${at + k + 1}`).join(', ')})`; });
    const set = COLS.filter(c => c !== 'source' && c !== 'txn_key');
    await adsQuery(`INSERT INTO ads_funnel_purchases (id, ${COLS.map(c => `"${c}"`).join(', ')}) VALUES ${values.join(', ')} ON CONFLICT (source, txn_key) DO UPDATE SET ${set.map(c => `"${c}" = EXCLUDED."${c}"`).join(', ')}, updated_at = now()`, params);
  }
  return list.length;
}
// → { ok, kit: { rows, kept, done }, circle: { ... }, note }. Never throws. preview: asks nothing and keeps nothing.
export async function runFunnels({ preview = false, now = new Date(), budgetMs = Number(process.env.ADS_FUNNELS_BUDGET_MS) || BUDGET_MS } = {}) {
  const ids = makeIds(), out = { ok: true, kit: { rows: 0, kept: 0, done: false }, circle: { rows: 0, kept: 0, done: false }, note: '' };
  if (!ids) return { ...out, ok: false, note: NOT_SET_UP };
  if (preview) return { ...out, preview: true, note: `Would read ${[kitConfigured() && 'Kit', circleConfigured() && 'Circle'].filter(Boolean).join(' and ') || 'nothing (neither Kit nor Circle is connected)'} and keep only the purchases of the ${FUNNELS.length} course funnels.` };
  const until = Date.now() + budgetMs;
  try {
    await ensureAdsTables();
    const st = await readState(), save = () => saveState(st), nowMs = now.getTime();
    if (kitConfigured() && due(st.kit, nowMs)) {
      const s = st.kit;
      if (!s.reading) Object.assign(s, { reading: true, cursor: '', rows: 0, kept: 0, note: '' });
      const names = await kitProductNames({ timeoutMs: 8000 });
      while (until - Date.now() > 3000) {
        let r;
        try { r = await kitPurchasePages({ after: s.cursor, deadline: until, requestMs: 20000, perPage: 500, maxPages: 2 }); }
        catch (e) { s.note = `Kit couldn’t be read just now (${scrub(e) || 'no reason given'}).`; break; }
        const rows = [];
        for (const p of r.purchases) { const x = fromKit(p, names, ids); if (x.row && inFunnel(x.row.product)) rows.push(x.row); }
        if (rows.length) await saveFunnelPurchases(rows);
        s.cursor = r.next; s.rows += r.purchases.length; s.kept += rows.length; out.kit.rows += r.purchases.length; out.kit.kept += rows.length;
        if (r.done) { Object.assign(s, { reading: false, cursor: '', pass_done_at: now.toISOString(), note: '' }); out.kit.done = true; break; }
        await save();
        if (r.timedOut) break;
      }
      await save();
    }
    if (circleConfigured() && due(st.circle, nowMs) && until - Date.now() > 3000) {
      const s = st.circle;
      if (!s.reading) Object.assign(s, { reading: true, page: 1, rows: 0, kept: 0, note: '', unavailable: false });
      while (until - Date.now() > 3000) {
        const r = await circlePurchasePage({ page: s.page, path: s.path, timeoutMs: Math.max(1, Math.floor(Math.min(20000, until - Date.now()))) });
        if (r.unavailable) { Object.assign(s, { reading: false, unavailable: true, pass_done_at: now.toISOString(), note: r.note }); break; }
        if (!r.ok) { s.note = r.note; break; }
        s.path = r.path;
        const rows = [];
        for (const p of r.purchases) { const x = fromCircle(p, ids); if (x.row && inFunnel(x.row.product)) rows.push(x.row); }
        if (rows.length) await saveFunnelPurchases(rows);
        s.rows += r.purchases.length; s.kept += rows.length; out.circle.rows += r.purchases.length; out.circle.kept += rows.length;
        if (!r.next) { Object.assign(s, { reading: false, page: 1, pass_done_at: now.toISOString(), note: '' }); out.circle.done = true; break; }
        s.page = r.next; await save();
      }
      await save();
    }
    out.note = [st.kit.note, st.circle.note].filter(Boolean).join(' ') || `Read ${out.kit.rows + out.circle.rows} purchases; kept ${out.kit.kept + out.circle.kept} that belong to a course funnel.`;
  } catch (e) { out.ok = false; out.note = `The course funnels couldn’t be read just now (${scrub(e) || 'no reason given'}).`; }
  return out;
}
