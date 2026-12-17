// QUIZ REVENUE (Quiz page, Dec 2026). Jake's asks: "what revenue has been made against the ad costs to promote this quiz", then "we need to also be tracking the sales that come
// from the email automations in Kit that are built on this", people who stayed on the membership and people who bought Wisdom School.
//
// SO IT COUNTS EVERY QUIZ TAKER, NOT ONLY THOSE FROM ADS. Each person belongs to the way they FIRST arrived at the quiz (a Meta ad, a Kit email, the website, anything else), and
// everything they have paid since counts for that route, whatever they bought and however they were reached afterwards: the quiz's Kit automations (the report email, the 7-day
// practice and its follow-ups) nurture people from every route, so their sales land here because the buyer's email is the quiz taker's. The ad spend is set only against the ad route.
//
// FOUR READS, ALL READ ONLY:
//   1. Quiz takers: the quiz site's /api/admin/lead-keys (practice-report). Per lead: a MATCH KEY (a one-way key of their email), when they finished, and the link tags they arrived with.
//   2. Sales: the Transactions tab of the EP Revenue & Metrics sheet (lib/ops/ledgersync.js fills it from both Stripe accounts and PayPal), read by column heading with the ledger's own
//      row reader (lib/ops/adscustomers.js `fromLedger`). Stripe rows carry the buyer's email in "Email"; PayPal rows carry it in "Customer", so that is used when "Email" is empty.
//      Each email becomes the same match key on the line it is read and is dropped.
//   3. Free trials: Stripe's subscriptions that began with a trial (STRIPE_TRIALS_KEY, the key Business › Free trials uses), with the customer's email to match. Where each trial stands
//      comes from lib/ops/trials.js `stageOf`. The key needs Read on Customers for this; without it the page says so and the money still shows.
//   4. Ad spend: Meta's daily numbers in ads_results, for the campaigns (made in Ops or adopted) whose campaign tag (utm_campaign) is seen on quiz leads.
//
// THE MATCH KEY: HMAC-SHA256 of the lower-cased, trimmed email, with a key derived from the quiz's admin password (QUIZ_ADMIN_KEY here, ADMIN_KEY on the quiz site) and its own purpose
// label; the quiz site uses the same derivation (practice-report lib/matchKeys.ts) and returns a fingerprint, so a mismatch is said, not silently matched to nobody.
//
// THE RULES:
//   - A sale counts when it is on or after the day of the buyer's FIRST quiz, and that first quiz falls in the period. Refunded and $0 sales don't count.
//   - People who had bought from EP before the quiz are shown apart ("already customers").
//   - Routes: "Meta ads" = a campaign tag of a campaign we have spend for, or a Meta source with no tag (counted, named in a note); "Kit emails" = source kit or medium email;
//     "EP website" = the site as source or referrer; "Other" = the rest (direct, search, other sites).
//   - Nothing about a person is stored, logged or returned: only totals.
import crypto from 'node:crypto';
import { readRange, colLetter, googleConfigured } from '../google.js';
import { etDay } from '../kit.js';
import { findHeadings, fromLedger, sheetDate, LEDGER_TAB, METRICS_SHEET } from './adscustomers.js';
import { adsTablesExist, peekRows, resultTotals } from './adsstore.js';
import { readAdoption, watched } from './adsadoptstore.js';
import { stageOf, trialsConfigured } from './trials.js';

const MATCH_PURPOSE = 'ep-quiz-match-v1';
const LOOKBACK_DAYS = 400;
const HEAD_ROWS = 10;
const quizBase = () => (process.env.QUIZ_REPORT_URL || 'https://report.embodiedphilosophy.com').trim().replace(/\/+$/, '');
const quizKey = () => (process.env.QUIZ_ADMIN_KEY || '').trim();
const stripeBase = () => (process.env.STRIPE_API_BASE || 'https://api.stripe.com').replace(/\/$/, '');
const META_SOURCE = /^(meta|facebook|fb|instagram|ig)$/i;
const EMAILISH = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tagOf = v => String(v || '').trim().toLowerCase();
export const ROUTES = [['ads', 'Meta ads'], ['email', 'Kit emails'], ['site', 'EP website'], ['other', 'Other']];

// → null without a key; else { fingerprint, key(email) }. The same derivation as the quiz site (see the top of this file).
export function matcher(password = quizKey()) {
  if (!password) return null;
  const s = crypto.createHash('sha256').update(`${MATCH_PURPOSE}:${password}`).digest();
  const mac = t => crypto.createHmac('sha256', s).update(t).digest('hex');
  return { fingerprint: mac('fingerprint').slice(0, 12), key: email => mac(`person|${String(email).trim().toLowerCase()}`) };
}

// ---- 1. The quiz's leads as match keys. → { ok, leads: [{ k, day, source, medium, campaign, content }], note }
async function readLeadKeys(m, { timeoutMs = 20000 } = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${quizBase()}/api/admin/lead-keys?days=${LOOKBACK_DAYS}`, { headers: { 'x-ep-key': quizKey() }, cache: 'no-store', signal: ctl.signal });
    if (r.status === 404) return { ok: false, note: 'The quiz site didn’t answer for its leads. It may need the latest version deployed, or QUIZ_ADMIN_KEY doesn’t match its ADMIN_KEY.' };
    const j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j?.leads)) return { ok: false, note: 'The quiz site couldn’t give its leads just now. Try again in a moment.' };
    if (!j.fingerprint || j.fingerprint !== m.fingerprint) return { ok: false, note: 'The quiz site and Ops don’t hold the same quiz password (QUIZ_ADMIN_KEY in Ops, ADMIN_KEY on the quiz site), so buyers can’t be matched. Make them the same and redeploy.' };
    const leads = j.leads.filter(x => x && /^[0-9a-f]{64}$/.test(String(x.k || '')) && x.at && !Number.isNaN(+new Date(x.at)))
      .map(x => ({ k: String(x.k), day: etDay(x.at), source: tagOf(x.source), medium: tagOf(x.medium), campaign: tagOf(x.campaign), content: String(x.content || '').trim().slice(0, 120) }));
    return { ok: true, leads, note: '' };
  } catch (e) {
    return { ok: false, note: e?.name === 'AbortError' ? 'The quiz site took too long to give its leads.' : 'The quiz site couldn’t be reached for its leads just now.' };
  } finally { clearTimeout(t); }
}

// ---- 2. Sales from the Transactions tab. → { ok, sales: [{ k, day, cents, product }], through, unmatchable, note }
const NAMES = [['date', 'Date'], ['gross', 'Gross'], ['refunds', 'Refunds'], ['email', 'Email'], ['customer', 'Customer'], ['stripe', 'Stripe Charge ID'], ['paypal', 'PayPal Capture ID'], ['product', 'Product']];
async function readSales(m, since) {
  if (!googleConfigured()) return { ok: false, note: 'Google isn’t connected, so the revenue sheet can’t be read.', sales: [] };
  const sheet = METRICS_SHEET();
  try {
    const head = findHeadings(await readRange(sheet, `'${LEDGER_TAB}'!A1:AZ${HEAD_ROWS}`), NAMES), at = head.at;
    const need = ['date', 'gross', 'email'].filter(k => at[k] === undefined), ids = ['stripe', 'paypal'].filter(k => at[k] !== undefined);
    if (!head.row) return { ok: false, note: `Your revenue sheet’s ${LEDGER_TAB} tab has no row of headings, so its sales can’t be read.`, sales: [] };
    if (need.length || !ids.length) return { ok: false, note: `Your revenue sheet’s ${LEDGER_TAB} tab has no column headed “${NAMES.find(n => n[0] === (need[0] || 'stripe'))[1]}”, so its sales can’t be matched to quiz takers.`, sales: [] };
    const keys = NAMES.map(n => n[0]).filter(k => at[k] !== undefined), cols = {};
    await Promise.all(keys.map(async k => { const L = colLetter(at[k]); cols[k] = await readRange(sheet, `'${LEDGER_TAB}'!${L}${head.row + 1}:${L}`); }));
    const n = Math.max(0, ...keys.map(k => (cols[k] || []).length)), person = { person: m.key, txn: (s, id) => `${s}|${String(id).trim()}` };
    const seen = new Set(), sales = [];
    let through = '', unmatchable = 0;
    for (let i = 0; i < n; i++) {
      const row = []; for (const k of keys) row[at[k]] = cols[k]?.[i]?.[0] ?? '';
      // PayPal rows keep the payer's email under "Customer" (Stripe rows keep a customer id there)
      if (!String(row[at.email] ?? '').trim() && at.customer !== undefined && EMAILISH.test(String(row[at.customer] ?? '').trim())) row[at.email] = row[at.customer];
      const r = fromLedger(row, at, person);
      if (r.skip === 'no_email') { if ((sheetDate(cols.date?.[i]?.[0])?.day || '') >= since) unmatchable++; continue; }
      if (!r.row || seen.has(r.row.txn_key)) continue;
      seen.add(r.row.txn_key);
      if (r.row.day > through) through = r.row.day;
      if (r.row.refunded || !(r.row.cents > 0)) continue;
      sales.push({ k: r.row.identity_key, day: r.row.day, cents: r.row.cents, product: r.row.product || 'Other' });
    }
    return { ok: true, sales, through, unmatchable, note: '' };
  } catch (e) {
    const s = String(e?.message || e);
    return { ok: false, note: /403|permission/i.test(s) ? 'The revenue sheet isn’t shared with the dashboard, so its sales can’t be read.' : 'The revenue sheet couldn’t be read just now. Try again in a moment.', sales: [] };
  }
}

// ---- 3. Free trials with the customer's email turned into a match key. → { ok, trials: [{ k, day, product, stage }], note }
const trialNote = e => e?.status === 403 ? 'Free trials can’t be matched to quiz takers yet: the Stripe key Ops uses for free trials (STRIPE_TRIALS_KEY) needs Read access to Customers as well. Add it to that restricted key in Stripe and the trials will show here.'
  : e?.status === 401 ? 'Stripe didn’t accept the free-trials key (STRIPE_TRIALS_KEY), so trials aren’t shown.' : 'Stripe couldn’t be read for free trials just now, so they aren’t shown.';
async function readTrials(m, { now = Date.now() } = {}) {
  if (!trialsConfigured()) return { ok: false, trials: [], note: 'Stripe isn’t connected for free trials (STRIPE_TRIALS_KEY), so trials aren’t shown.' };
  const since = Math.floor(now / 1000) - LOOKBACK_DAYS * 86400, out = [];
  try {
    let after = '', pages = 0, more = true;
    while (more && pages < 10) {
      const r = await fetch(`${stripeBase()}/v1/subscriptions?status=all&limit=100&created[gte]=${since}&expand[]=data.customer&expand[]=data.plan.product${after ? `&starting_after=${encodeURIComponent(after)}` : ''}`,
        { headers: { Authorization: `Bearer ${process.env.STRIPE_TRIALS_KEY}` }, cache: 'no-store', signal: AbortSignal.timeout(20000) });
      if (!r.ok) { const e = new Error('stripe'); e.status = r.status; throw e; }
      const j = await r.json();
      for (const s of j.data || []) {
        if (!s.trial_start) continue;
        const email = typeof s.customer === 'object' ? s.customer?.email : '';
        if (!email || !EMAILISH.test(String(email).trim())) continue;
        const p = s.plan?.product, name = typeof p === 'object' ? String(p?.name || '').trim() : '';
        out.push({ k: m.key(email), day: etDay(new Date(s.created * 1000).toISOString()), product: name || 'A subscription', stage: stageOf(s, Math.floor(now / 1000)) });
      }
      more = Boolean(j.has_more); after = j.data?.length ? j.data[j.data.length - 1].id : ''; pages++;
      if (!after) more = false;
    }
    return { ok: true, trials: out, note: '' };
  } catch (e) { return { ok: false, trials: [], note: trialNote(e) }; }
}

// ---- 4. The campaigns whose tag reaches the quiz. → [{ id, name, tag }]
async function taggedCampaigns() {
  const out = [];
  if (await adsTablesExist().catch(() => false)) {
    for (const c of await peekRows('campaigns', {}, { limit: 1000 }).catch(() => [])) {
      const tag = tagOf(c.utm?.utm_campaign);
      if (tag && c.meta_campaign_id && !String(c.meta_campaign_id).startsWith('dryrun-')) out.push({ id: c.id, name: c.name || tag, tag });
    }
  }
  try { for (const r of watched(await readAdoption())) if (tagOf(r.tag)) out.push({ id: r.id, name: r.name || tagOf(r.tag), tag: tagOf(r.tag) }); } catch { /* no adopted campaigns */ }
  return out;
}

const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const SITE = /(^|\.)embodiedphilosophy\.com$/;
export function routeOf(l, adTags) {
  if ((l.campaign && adTags.has(l.campaign)) || META_SOURCE.test(l.source)) return 'ads';
  if (l.source === 'kit' || l.medium === 'email' || /kit|convertkit/.test(l.source)) return 'email';
  if (SITE.test(l.source)) return 'site';
  return 'other';
}

// ---- The arithmetic. Pure. → the panel's numbers (totals only)
export function quizReturn({ leads, sales, trials = [], campaigns, spend, from, to }) {
  const quizTags = new Set(leads.map(l => l.campaign).filter(Boolean));
  const ours = campaigns.filter(c => quizTags.has(c.tag)), adTags = new Set(ours.map(c => c.tag));
  const spentBy = new Map(); for (const r of spend) spentBy.set(r.campaign_id, (spentBy.get(r.campaign_id) || 0) + (Number(r.spend_cents) || 0));
  const byCampaign = new Map();
  for (const c of ours) { const x = byCampaign.get(c.tag) || { tag: c.tag, name: c.name, spend_cents: 0 }; x.spend_cents += spentBy.get(c.id) || 0; byCampaign.set(c.tag, x); }
  const spend_cents = [...byCampaign.values()].reduce((t, c) => t + c.spend_cents, 0);

  // Each person's FIRST quiz (over the whole lookback) decides their route; they belong to the period only if it falls in it
  const first = new Map();
  for (const l of leads) { const f = first.get(l.k); if (!f || l.day < f.day) first.set(l.k, l); }
  const people = [...first].filter(([, l]) => l.day >= from && l.day <= to);
  const untaggedMeta = people.filter(([, l]) => META_SOURCE.test(l.source) && !l.campaign).length;

  const salesBy = new Map(); for (const s of sales) { const a = salesBy.get(s.k) || []; a.push(s); salesBy.set(s.k, a); }
  const trialsBy = new Map(); for (const t of trials) { const a = trialsBy.get(t.k) || []; a.push(t); trialsBy.set(t.k, a); }
  const blank = () => ({ people: 0, buyers: 0, sales: 0, cents: 0, already_buyers: 0, already_cents: 0, trial_now: 0, trial_paid: 0, trial_dropped: 0 });
  const routes = Object.fromEntries(ROUTES.map(([k]) => [k, blank()])), all = blank();
  const products = new Map(), links = new Map(), timing = { same: { count: 0, cents: 0 }, week: { count: 0, cents: 0 }, later: { count: 0, cents: 0 } };
  for (const [k, l] of people) {
    const route = routeOf(l, adTags), R = routes[route];
    const linkKey = `${route}|${l.source}|${l.campaign}|${l.content}`, link = links.get(linkKey) || { route, source: l.source, campaign: l.campaign, content: l.content, people: 0, buyers: 0, cents: 0 };
    link.people++; links.set(linkKey, link);
    for (const X of [R, all]) X.people++;
    for (const t of (trialsBy.get(k) || []).filter(t => t.day >= l.day)) {
      const key = t.stage === 'trial' || t.stage === 'leaving' ? 'trial_now' : t.stage === 'dropped' ? 'trial_dropped' : 'trial_paid';
      for (const X of [R, all]) X[key]++;
    }
    const mine = salesBy.get(k) || [], after = mine.filter(s => s.day >= l.day);
    if (!after.length) continue;
    const before = mine.some(s => s.day < l.day), cents = after.reduce((t, s) => t + s.cents, 0);
    for (const X of [R, all]) { X.buyers++; X.sales += after.length; X.cents += cents; if (before) { X.already_buyers++; X.already_cents += cents; } }
    link.buyers++; link.cents += cents;
    for (const s of after) {
      const p = products.get(s.product) || { product: s.product, count: 0, cents: 0 }; p.count++; p.cents += s.cents; products.set(s.product, p);
      const gap = (new Date(`${s.day}T12:00:00Z`) - new Date(`${l.day}T12:00:00Z`)) / 864e5, b = gap < 1 ? timing.same : gap <= 7 ? timing.week : timing.later;
      b.count++; b.cents += s.cents;
    }
  }
  const ratio = (a, b) => (b > 0 ? Math.round((a / b) * 100) / 100 : null);
  const sortCents = (a, b) => b.cents - a.cents || b.count - a.count;
  return {
    from, to, spend_cents, all, routes,
    ads_roas: ratio(routes.ads.cents, spend_cents), ads_new_roas: ratio(routes.ads.cents - routes.ads.already_cents, spend_cents),
    campaigns: [...byCampaign.values()].sort((a, b) => b.spend_cents - a.spend_cents),
    products: [...products.values()].sort(sortCents),
    links: [...links.values()].sort((a, b) => b.cents - a.cents || b.people - a.people),
    timing, untagged_meta_leads: untaggedMeta,
  };
}

// ---- The whole panel. Never throws. → { ok, todo?, note?, ...quizReturn, through, trials_ok, notes }
export async function loadQuizReturn({ days = 30, now = new Date() } = {}) {
  const m = matcher();
  if (!m) return { ok: false, todo: 'Add QUIZ_ADMIN_KEY in Vercel (ep-ops): the same password as the quiz’s /admin page.' };
  const to = etDay(now), from = addDays(to, -(days - 1));
  const [quiz, money, trials, campaigns] = await Promise.all([readLeadKeys(m), readSales(m, from), readTrials(m, { now: +now }), taggedCampaigns().catch(() => [])]);
  if (!quiz.ok) return { ok: false, note: quiz.note };
  if (!money.ok) return { ok: false, note: money.note };
  let spend = [];
  try { spend = campaigns.length && (await adsTablesExist()) ? await resultTotals({ since: from, until: to }) : []; }
  catch { return { ok: false, note: 'The ad spend couldn’t be read just now. Try again in a moment.' }; }
  const r = quizReturn({ leads: quiz.leads, sales: money.sales, trials: trials.trials, campaigns, spend, from, to });
  const notes = [];
  if (money.through && money.through < to) notes.push(`The revenue sheet has sales up to ${new Date(`${money.through}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}; anything bought since isn’t counted yet.`);
  if (!trials.ok) notes.push(trials.note);
  else notes.push('A free trial costs nothing until it ends, so it shows under “Free trials” until its first payment, then in the money.');
  if (money.unmatchable) notes.push(`${money.unmatchable} ${money.unmatchable === 1 ? 'sale' : 'sales'} in the revenue sheet since ${new Date(`${from}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} ${money.unmatchable === 1 ? 'has' : 'have'} no email on ${money.unmatchable === 1 ? 'it' : 'them'} (mostly SamCart charges), so ${money.unmatchable === 1 ? 'it' : 'they'} can’t be matched to anyone.`);
  notes.push('Someone who paid with a different email from the one they gave the quiz can’t be matched, so this can read a little low.');
  if (r.untagged_meta_leads) notes.push(`${r.untagged_meta_leads} ${r.untagged_meta_leads === 1 ? 'person' : 'people'} came from Meta with no campaign tag on the link; they are counted under Meta ads.`);
  if (!campaigns.length) notes.push('No ad campaign with a campaign tag is in Ops yet (made in Ops, or adopted in Ad Campaigns › Live in Meta), so there is no ad spend to set against the quiz.');
  return { ok: true, ...r, through: money.through, trials_ok: trials.ok, notes };
}
