// RETURN ON QUIZ ADS (Quiz page, Dec 2026). Jake's ask: "what revenue has been made against the ad costs to promote this quiz".
//
// THE ANSWER IS WORKED OUT FROM THREE READS, ALL READ ONLY:
//   1. Who took the quiz after an ad: the quiz site's /api/admin/lead-keys (practice-report repo). Per lead: a MATCH KEY (a one-way key of their email), when they finished
//      and the link tags they arrived with. Never a name or an email.
//   2. Who paid, and how much: the Transactions tab of the EP Revenue & Metrics sheet (Make fills it from Stripe and PayPal, so Circle, Kit and SamCart sales are in it), read by
//      column heading exactly as the customer ledger reads it (lib/ops/adscustomers.js `fromLedger`). Each buyer's email is turned into the same match key ON THE LINE IT IS READ
//      and then dropped. Nothing about a person is stored, logged or returned.
//   3. What the ads cost: Meta's daily numbers already kept in ads_results (the hourly sync), for the campaigns, made in Ops or adopted, whose campaign tag (utm_campaign) is seen
//      on quiz leads.
//
// THE MATCH KEY: HMAC-SHA256 of the lower-cased, trimmed email, with a key derived from the quiz's admin password (QUIZ_ADMIN_KEY here, ADMIN_KEY on the quiz site) and its own
// purpose label. The quiz site uses exactly the same derivation (practice-report lib/matchKeys.ts) and returns a fingerprint of its key: if the two don't agree the page says so
// instead of quietly matching nobody.
//
// THE RULES (cautious, like real sales: never flattering the ads):
//   - An AD LEAD is a quiz lead whose campaign tag belongs to a campaign we have spend for. Meta clicks with no tag are counted and named, but their sales are NOT credited to the
//     ads (their cost can't be matched either).
//   - A sale is credited when the buyer's match key is an ad lead's, the sale is on or after the day of that person's FIRST ad lead, and that first ad lead falls in the period.
//     Every product counts (the quiz's own offers and anything bought later, such as Meditation Resolution), and is listed by product.
//   - People who had already bought from EP before the quiz are shown apart ("already customers"), because the ad may not be why they bought.
//   - Refunded sales and sales of $0 don't count. A buyer who paid with a different email from the quiz's can't be matched: the page says so.
//   - The sheet lags (Make fills it), and the monthly Meditation Pass starts with a free week: the page says how recent the sheet is and that trial payments come later.
import crypto from 'node:crypto';
import { readRange, colLetter, googleConfigured } from '../google.js';
import { etDay } from '../kit.js';
import { findHeadings, fromLedger, LEDGER_TAB, METRICS_SHEET } from './adscustomers.js';
import { adsTablesExist, peekRows, resultTotals } from './adsstore.js';
import { readAdoption, watched } from './adsadoptstore.js';

const MATCH_PURPOSE = 'ep-quiz-match-v1';
const LOOKBACK_DAYS = 400;          // how far back quiz leads are read: enough to see which campaign tags reach the quiz, and each person's first ad lead
const HEAD_ROWS = 10;
const quizBase = () => (process.env.QUIZ_REPORT_URL || 'https://report.embodiedphilosophy.com').trim().replace(/\/+$/, '');
const quizKey = () => (process.env.QUIZ_ADMIN_KEY || '').trim();
const META_SOURCE = /^(meta|facebook|fb|instagram|ig)$/i;
const tagOf = v => String(v || '').trim().toLowerCase();

// → null without a key; else { fingerprint, key(email) }. The same derivation as the quiz site (see the top of this file).
export function matcher(password = quizKey()) {
  if (!password) return null;
  const s = crypto.createHash('sha256').update(`${MATCH_PURPOSE}:${password}`).digest();
  const mac = t => crypto.createHmac('sha256', s).update(t).digest('hex');
  return { fingerprint: mac('fingerprint').slice(0, 12), key: email => mac(`person|${String(email).trim().toLowerCase()}`) };
}

// ---- 1. The quiz's leads as match keys. → { ok, leads: [{ k, day, source, campaign, content }], note }
async function readLeadKeys(m, { timeoutMs = 20000 } = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${quizBase()}/api/admin/lead-keys?days=${LOOKBACK_DAYS}`, { headers: { 'x-ep-key': quizKey() }, cache: 'no-store', signal: ctl.signal });
    if (r.status === 404) return { ok: false, note: 'The quiz site didn’t answer for its leads. It may need the latest version deployed, or QUIZ_ADMIN_KEY doesn’t match its ADMIN_KEY.' };
    const j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j?.leads)) return { ok: false, note: 'The quiz site couldn’t give its leads just now. Try again in a moment.' };
    if (!j.fingerprint || j.fingerprint !== m.fingerprint) return { ok: false, note: 'The quiz site and Ops don’t hold the same quiz password (QUIZ_ADMIN_KEY in Ops, ADMIN_KEY on the quiz site), so buyers can’t be matched. Make them the same and redeploy.' };
    const leads = j.leads.filter(x => x && /^[0-9a-f]{64}$/.test(String(x.k || '')) && x.at && !Number.isNaN(+new Date(x.at)))
      .map(x => ({ k: String(x.k), day: etDay(x.at), source: tagOf(x.source), campaign: tagOf(x.campaign), content: String(x.content || '').trim().slice(0, 120) }));
    return { ok: true, leads, note: '' };
  } catch (e) {
    return { ok: false, note: e?.name === 'AbortError' ? 'The quiz site took too long to give its leads.' : 'The quiz site couldn’t be reached for its leads just now.' };
  } finally { clearTimeout(t); }
}

// ---- 2. Sales from the Transactions tab, each buyer turned into a match key on the line it is read. → { ok, sales: [{ k, day, cents, product }], through, note }
const NAMES = [['date', 'Date'], ['gross', 'Gross'], ['refunds', 'Refunds'], ['email', 'Email'], ['stripe', 'Stripe Charge ID'], ['paypal', 'PayPal Capture ID'], ['product', 'Product']];
async function readSales(m) {
  if (!googleConfigured()) return { ok: false, note: 'Google isn’t connected, so the revenue sheet can’t be read.', sales: [] };
  const sheet = METRICS_SHEET();
  try {
    const head = findHeadings(await readRange(sheet, `'${LEDGER_TAB}'!A1:AZ${HEAD_ROWS}`), NAMES), at = head.at;
    const need = ['date', 'gross', 'email'].filter(k => at[k] === undefined), ids = ['stripe', 'paypal'].filter(k => at[k] !== undefined);
    if (!head.row) return { ok: false, note: `Your revenue sheet’s ${LEDGER_TAB} tab has no row of headings, so its sales can’t be read.`, sales: [] };
    if (need.length || !ids.length) return { ok: false, note: `Your revenue sheet’s ${LEDGER_TAB} tab has no column headed “${NAMES.find(n => n[0] === (need[0] || 'stripe'))[1]}”, so its sales can’t be matched to quiz takers.`, sales: [] };
    // One column at a time (cached reads, as After ad costs does), put back into rows at their own column positions so the ledger's own row reader can be used
    const keys = NAMES.map(n => n[0]).filter(k => at[k] !== undefined), cols = {};
    await Promise.all(keys.map(async k => { const L = colLetter(at[k]); cols[k] = await readRange(sheet, `'${LEDGER_TAB}'!${L}${head.row + 1}:${L}`); }));
    const n = Math.max(0, ...keys.map(k => (cols[k] || []).length)), person = { person: m.key, txn: (s, id) => `${s}|${String(id).trim()}` };
    const seen = new Set(), sales = [];
    let through = '';
    for (let i = 0; i < n; i++) {
      const row = []; for (const k of keys) row[at[k]] = cols[k]?.[i]?.[0] ?? '';
      const r = fromLedger(row, at, person);
      if (!r.row || seen.has(r.row.txn_key)) continue;
      seen.add(r.row.txn_key);
      if (r.row.day > through) through = r.row.day;
      if (r.row.refunded || !(r.row.cents > 0)) continue;
      sales.push({ k: r.row.identity_key, day: r.row.day, cents: r.row.cents, product: r.row.product || 'Other' });
    }
    return { ok: true, sales, through, note: '' };
  } catch (e) {
    const s = String(e?.message || e);
    return { ok: false, note: /403|permission/i.test(s) ? 'The revenue sheet isn’t shared with the dashboard, so its sales can’t be read.' : 'The revenue sheet couldn’t be read just now. Try again in a moment.', sales: [] };
  }
}

// ---- 3. The campaigns that send people to the quiz, and what they spent. → [{ id, name, tag }]
async function taggedCampaigns() {
  const out = [];
  if (await adsTablesExist().catch(() => false)) {
    for (const c of await peekRows('campaigns', {}, { limit: 1000 }).catch(() => [])) {
      const tag = tagOf(c.utm?.utm_campaign);
      if (tag && c.meta_campaign_id && !String(c.meta_campaign_id).startsWith('dryrun-')) out.push({ id: c.id, name: c.name || tag, tag });
    }
  }
  try { for (const r of watched(await readAdoption())) if (tagOf(r.tag)) out.push({ id: r.id, name: r.name || r.campaign_name || tagOf(r.tag), tag: tagOf(r.tag) }); } catch { /* no adopted campaigns */ }
  return out;
}

const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ---- The arithmetic. Pure. leads/sales as read above; campaigns: [{ id, name, tag }]; spend: [{ campaign_id, spend_cents }] for the period. → the panel's numbers (totals only)
export function quizReturn({ leads, sales, campaigns, spend, from, to }) {
  const quizTags = new Set(leads.map(l => l.campaign).filter(Boolean));
  const ours = campaigns.filter(c => quizTags.has(c.tag));                     // campaigns whose tag reaches the quiz
  const adTags = new Set(ours.map(c => c.tag));
  const spentBy = new Map(); for (const r of spend) spentBy.set(r.campaign_id, (spentBy.get(r.campaign_id) || 0) + (Number(r.spend_cents) || 0));
  const byCampaign = new Map();
  for (const c of ours) { const x = byCampaign.get(c.tag) || { tag: c.tag, name: c.name, spend_cents: 0 }; x.spend_cents += spentBy.get(c.id) || 0; byCampaign.set(c.tag, x); }
  const spend_cents = [...byCampaign.values()].reduce((t, c) => t + c.spend_cents, 0);

  // Each person's FIRST ad lead (over the whole lookback): they belong to the period only if that falls in it
  const first = new Map();
  for (const l of leads) if (adTags.has(l.campaign)) { const f = first.get(l.k); if (!f || l.day < f.day) first.set(l.k, l); }
  const inPeriod = new Map([...first].filter(([, l]) => l.day >= from && l.day <= to));
  const untagged = leads.filter(l => l.day >= from && l.day <= to && !l.campaign && META_SOURCE.test(l.source));
  const untaggedPeople = new Set(untagged.map(l => l.k).filter(k => !first.has(k))).size;

  const salesBy = new Map(); for (const s of sales) { const a = salesBy.get(s.k) || []; a.push(s); salesBy.set(s.k, a); }
  const products = new Map(), ads = new Map(), timing = { same: { count: 0, cents: 0 }, week: { count: 0, cents: 0 }, later: { count: 0, cents: 0 } };
  let revenue = 0, count = 0, buyers = 0, already = 0, alreadyCents = 0;
  for (const [k, l] of inPeriod) {
    const adKey = `${l.campaign}|${l.content}`, ad = ads.get(adKey) || { campaign: l.campaign, content: l.content, leads: 0, buyers: 0, cents: 0 };
    ad.leads++; ads.set(adKey, ad);
    const mine = salesBy.get(k) || [], after = mine.filter(s => s.day >= l.day);
    if (!after.length) continue;
    const before = mine.some(s => s.day < l.day), cents = after.reduce((t, s) => t + s.cents, 0);
    buyers++; ad.buyers++; ad.cents += cents; revenue += cents; count += after.length;
    if (before) { already++; alreadyCents += cents; }
    for (const s of after) {
      const p = products.get(s.product) || { product: s.product, count: 0, cents: 0 }; p.count++; p.cents += s.cents; products.set(s.product, p);
      const gap = (new Date(`${s.day}T12:00:00Z`) - new Date(`${l.day}T12:00:00Z`)) / 864e5, b = gap < 1 ? timing.same : gap <= 7 ? timing.week : timing.later;
      b.count++; b.cents += s.cents;
    }
  }
  const sortCents = (a, b) => b.cents - a.cents || b.count - a.count;
  return {
    from, to, spend_cents, revenue_cents: revenue, sales: count, buyers, leads: inPeriod.size,
    new_buyers: buyers - already, new_revenue_cents: revenue - alreadyCents, already_buyers: already, already_revenue_cents: alreadyCents,
    roas: spend_cents > 0 ? Math.round((revenue / spend_cents) * 100) / 100 : null,
    new_roas: spend_cents > 0 ? Math.round(((revenue - alreadyCents) / spend_cents) * 100) / 100 : null,
    campaigns: [...byCampaign.values()].sort((a, b) => b.spend_cents - a.spend_cents),
    products: [...products.values()].sort(sortCents),
    ads: [...ads.values()].sort((a, b) => b.cents - a.cents || b.leads - a.leads),
    timing, untagged_meta_leads: untaggedPeople,
  };
}

// ---- The whole panel. Never throws. days: the Quiz page's period. → { ok, todo?, note?, ...quizReturn, through, notes }
export async function loadQuizReturn({ days = 30, now = new Date() } = {}) {
  const m = matcher();
  if (!m) return { ok: false, todo: 'Add QUIZ_ADMIN_KEY in Vercel (ep-ops): the same password as the quiz’s /admin page.' };
  const to = etDay(now), from = addDays(to, -(days - 1));
  const [quiz, money, campaigns] = await Promise.all([readLeadKeys(m), readSales(m), taggedCampaigns().catch(() => [])]);
  if (!quiz.ok) return { ok: false, note: quiz.note };
  if (!money.ok) return { ok: false, note: money.note };
  if (!campaigns.length) return { ok: false, note: 'No ad campaign with a campaign tag is in Ops yet (made in Ops, or adopted in Ads › Live), so there is no ad spend to set against the quiz.' };
  let spend = [];
  try { spend = (await adsTablesExist()) ? await resultTotals({ since: from, until: to }) : []; }
  catch { return { ok: false, note: 'The ad spend couldn’t be read just now. Try again in a moment.' }; }
  const r = quizReturn({ leads: quiz.leads, sales: money.sales, campaigns, spend, from, to });
  const notes = [];
  if (money.through && money.through < to) notes.push(`The revenue sheet has sales up to ${new Date(`${money.through}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}; anything bought since isn’t counted yet.`);
  notes.push('The monthly Meditation Pass starts with a free week, so its first payment only shows about a week after checkout.');
  notes.push('Someone who paid with a different email from the one they gave the quiz can’t be matched, so this can read a little low.');
  if (r.untagged_meta_leads) notes.push(`${r.untagged_meta_leads} ${r.untagged_meta_leads === 1 ? 'person' : 'people'} came from Meta with no campaign tag on the link, so their purchases aren’t counted for the ads.`);
  return { ok: true, ...r, through: money.through, notes };
}
