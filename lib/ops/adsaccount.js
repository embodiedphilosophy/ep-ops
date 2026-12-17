// Ads › Campaigns › "In your Meta account" (Ads account view). Every campaign in the REAL ad account, however it was made (Ops, Ads Manager, Make's Ad Agent), with its last 7 and 30 full
// days. This file only LOOKS: it uses the client's read functions only (account, campaigns, ad sets, campaign results a day at a time), writes nothing to Meta and makes no table.
// The hands-on buttons for the campaigns not made in Ops (Pause, Resume, +20%, an exact budget, Reverse) are in adsmanual.js, behind the one write gate; they only ever bring this kept
// look in line afterwards (noteChange). There are no automatic rules for these campaigns. Make's Ad Agent keeps doing its own work.
//
// Meta calls per fresh look: 1 (the account, for its time zone) + the campaigns (paged) + the ad sets (paged) + 31 days of results per campaign (paged). Each look is also SAVED in the
// database (ads_settings, key meta_snapshot), and the hourly safety net saves one after its own read (saveFromWatch), so a page normally opens from the saved look without asking Meta:
// Vercel runs many short-lived copies of Ops that don't share memory, and the saved look is what they share. The answer is also kept in this process
// for 5 minutes, so opening the page again costs nothing; "Refresh" asks Meta again, at most once a minute per person. A failed look is kept for a minute so a rate limit isn't hammered, and the
// last good look (if any) is shown beside the plain-English reason. Nothing here throws for what Meta says.
//
// "Needs a look" is the safety net's own judgement (evaluate() in adswatch.js, with the same thresholds from Settings): running past its end time, no end date and no cap, spending with nothing
// to show, return under the floor. "Made in Ops" is a campaign whose Meta id is in ads_campaigns (looked up only when the Ads tables exist; nothing is made to look).
import { hasToken, listAllCampaigns, listAllAdSets, getAccount, getAccountInsights, getInsights, managerUrl, RATE_LIMIT_CODES } from './meta-ads.js';
import { adsTablesExist, peekRows } from './adsstore.js';
import { getConfig, DEFAULT_CONFIG, readSettingValue, writeSetting } from './alerts.js';
import { evaluate, dayIn } from './adswatch.js';
import { addDays } from './adssync.js';
import { readAdoption } from './adsadoptstore.js';
import { returnOf, resultsOf, sumRows, budgetPlan } from './adsaccountmath.js';

const NY = 'America/New_York', HOUR = 3600e3, TTL = 5 * 60e3, FAIL_TTL = 60e3, REFRESH_GAP = 60e3;
const REASON = {
  permission: 'Meta didn’t accept the ads access key. It may have expired, or it may not be allowed to read ads. Check the key in Vercel (Settings › Connections and jobs shows what is set).',
  rate_limit: 'Meta asked us to slow down (too many requests). Give it a few minutes and press Refresh.',
  timeout: 'Meta took too long to answer. Try again in a minute.',
  network: 'Couldn’t reach Meta (a network problem). Try again in a minute.',
  other: 'Meta answered with an error. Try again in a minute; if it keeps happening, tell Jacob.',
};
const NOT_CONNECTED = 'Meta isn’t connected yet: add the ads access key (META_ADS_TOKEN) in Vercel. Settings › Connections and jobs shows what is missing.';

// What went wrong, in one of five plain classes (never Meta's own wording: it can carry ids)
export function classify(r) {
  if (r?.notConnected) return 'not_connected';
  if (RATE_LIMIT_CODES.includes(r?.code)) return 'rate_limit';
  if (r?.timeout) return 'timeout';
  if (r?.network) return 'network';
  if ([10, 102, 190].includes(r?.code) || (r?.code >= 200 && r?.code <= 299) || [401, 403].includes(r?.status)) return 'permission';
  return 'other';
}

// ---- Looking at Meta (cached in this process)
let cache = null, inflight = null, lastGood = null;
const accountKey = () => (process.env.META_AD_ACCOUNT_ID || '').trim();
const refreshes = new Map();   // person → when they last pressed Refresh

async function look(now) {
  const t = now.getTime(), account = await getAccount();
  if (account.notConnected) return { state: 'not_connected', at: t, message: account.error };
  if (!account.ok && ['rate_limit', 'permission'].includes(classify(account))) return { state: 'error', at: t, reason: classify(account), message: REASON[classify(account)] };
  const tz = (account.ok && account.timezone_name) || NY, today = dayIn(now, tz), since = addDays(today, -30);
  const [campaigns, adsets, insights] = await Promise.all([listAllCampaigns(), listAllAdSets(), getAccountInsights({ level: 'campaign', since, until: today })]);
  return assemble({ t, account, tz, today, since, campaigns, adsets, insights });
}
// What Meta said, as one look (shared by the page's own look and the safety net's hourly one)
function assemble({ t, account, tz, today, since, campaigns, adsets, insights }) {
  if (campaigns.notConnected) return { state: 'not_connected', at: t, message: campaigns.error };
  if (!campaigns.ok) { const c = classify(campaigns); return { state: 'error', at: t, reason: c, message: REASON[c] }; }
  const notes = [];
  if (campaigns.truncated) notes.push('This ad account has more campaigns than could be read in one go, so the list stops short.');
  if (!adsets.ok) notes.push(`Ad set details couldn’t be read just now (${REASON[classify(adsets)].split('.')[0].toLowerCase()}), so “no end date” warnings are left out this time.`);
  if (!insights.ok) notes.push(`Spending and results couldn’t be read just now (${REASON[classify(insights)].split('.')[0].toLowerCase()}), so those columns show “—”.`);
  else if (insights.truncated) notes.push('There were more results than could be read in one go, so the spending shown may be a little short.');
  return { state: notes.length ? 'partial' : 'ok', at: t, tz, today, since, account: { ok: !!account.ok, timezone_name: account.timezone_name || '' }, campaigns, adsets, insights, adsetsOk: adsets.ok, insightsOk: insights.ok, notes };
}

// ---- The saved look (shared by every copy of Ops). Kept small: only what the pages use.
const SAVED_KEY = 'meta_snapshot', SAVED_TTL = 75 * 60e3;   // the safety net saves one every hour; a page uses one up to 75 minutes old
const slimRows = rows => (rows || []).map(r => ({ date: r.date, campaign_id: r.campaign_id, ...(r.adset_id ? { adset_id: r.adset_id } : {}), spend_cents: r.spend_cents, purchases: r.purchases, revenue_cents: r.revenue_cents, leads: r.leads,
  ...(r.registrations ? { registrations: r.registrations } : {}), ...(r.trials ? { trials: r.trials } : {}) }));   // sign-ups that are not a sale (lib/ops/adsconversions.js), only when there are some
const slim = snap => ({ ...snap, campaigns: { ok: snap.campaigns.ok, data: snap.campaigns.data || [], ...(snap.campaigns.truncated ? { truncated: true } : {}) },
  adsets: snap.adsetsOk ? { ok: true, data: snap.adsets.data || [] } : { ok: false },
  insights: snap.insightsOk ? { ok: true, rows: slimRows(snap.insights.rows), truncated: !!snap.insights.truncated, ...(snap.insights.at ? { at: snap.insights.at } : {}) } : { ok: false },
  // Ad Campaigns › Live in Meta: every ad set's last 30 days, a day at a time (only ad sets that spent have rows). Kept from the last good read when Meta is slow (at = when it was read).
  ...(snap.adsetInsights?.ok ? { adsetInsights: { ok: true, rows: slimRows(snap.adsetInsights.rows), at: snap.adsetInsights.at || snap.at, truncated: !!snap.adsetInsights.truncated } } : {}) });
async function saveLook(snap) {
  if (!['ok', 'partial'].includes(snap.state)) return;
  try {
    if (!(await adsTablesExist())) return;
    // A look made by a page (Refresh) has no ad-set numbers: the ones the hourly read saved are carried over, so Live keeps them
    if (!snap.adsetInsights?.ok) { const prev = await readSettingValue(SAVED_KEY, null).catch(() => null); if (prev?.key === accountKey() && prev.snap?.adsetInsights?.ok) snap = { ...snap, adsetInsights: prev.snap.adsetInsights }; }
    await writeSetting(SAVED_KEY, { key: accountKey(), saved_at: Date.now(), snap: slim(snap) }, 'Meta read');
  } catch (e) { console.error('Saving the Meta look failed', String(e.message || e).slice(0, 120)); }
}
// The saved look if it is recent enough (and for this ad account), else null. Read-only; never asks Meta.
export async function savedLook({ maxAge = SAVED_TTL, now = new Date() } = {}) {
  try {
    if (!(await adsTablesExist())) return null;
    const v = await readSettingValue(SAVED_KEY, null);
    return v?.snap && v.key === accountKey() && (v.saved_at || 0) > savedAfter && now.getTime() - v.snap.at < maxAge ? v.snap : null;
  } catch { return null; }
}
// The hourly safety net already reads the campaigns and ad sets; it hands them over here, with one more small read (31 days of results, only campaigns that spent have rows), and the look is saved.
export async function saveFromWatch(collected, now = new Date()) {
  const { account, campaigns, adsets, tz, today } = collected;
  if (!campaigns?.ok) return;
  const since = addDays(today, -30), t = now.getTime();
  const [read, setRead] = await Promise.all([getAccountInsights({ level: 'campaign', since, until: today }), getInsights({ level: 'adset', since, until: today })].map(p => p.catch(() => ({ ok: false, error: 'read failed' }))));
  // When Meta is slow, the numbers from the last good read are kept (with when they were read), so the pages show them rather than "—"
  const before = (!read.ok || !setRead.ok) ? await readSettingValue(SAVED_KEY, null).then(v => (v?.key === accountKey() ? v.snap : null)).catch(() => null) : null;
  const insights = read.ok ? { ...read, at: t } : before?.insights?.ok ? { ...before.insights, at: before.insights.at || before.at, stale: true } : read;
  const adsetInsights = setRead.ok ? { ...setRead, at: t } : before?.adsetInsights?.ok ? { ...before.adsetInsights, stale: true } : null;
  const snap = { ...assemble({ t, account, tz, today, since, campaigns, adsets, insights }), ...(adsetInsights ? { adsetInsights } : {}) };
  await saveLook(snap);
  const key = accountKey();
  if (['ok', 'partial'].includes(snap.state)) { cache = { key, snap }; lastGood = { key, snap }; }
}

// force = Refresh (the caller has already checked the once-a-minute rule). Returns the snapshot and whether it came from the cache.
async function snapshot({ force = false, now = new Date() } = {}) {
  if (!hasToken()) return { snap: { state: 'not_connected', at: now.getTime(), message: NOT_CONNECTED }, cached: false };
  const t = now.getTime(), key = accountKey();
  if (!force && cache && cache.key === key && t - cache.snap.at < (cache.snap.state === 'error' ? FAIL_TTL : TTL)) return { snap: cache.snap, cached: true };
  if (inflight && inflight.key === key) return { snap: await inflight.p, cached: false };
  if (!force) {   // the look the safety net (or another copy of Ops) saved: no Meta call
    const saved = await savedLook({ now });
    if (saved) { cache = { key, snap: saved }; lastGood = { key, snap: saved }; return { snap: saved, cached: true }; }
  }
  const p = look(now).then(async snap => { cache = { key, snap }; if (snap.state === 'ok' || snap.state === 'partial') { lastGood = { key, snap }; await saveLook(snap); } return snap; }).finally(() => { inflight = null; });
  inflight = { key, p };
  return { snap: await p, cached: false };
}

// Ad Campaigns › Live in Meta: the look the page would use now (saved, kept in memory, or fresh), without the rows. Never asks Meta when a recent look exists.
export async function currentLook({ now = new Date() } = {}) {
  const { snap } = await snapshot({ now });
  return ['ok', 'partial'].includes(snap.state) ? snap : (lastGood && lastGood.key === accountKey() ? lastGood.snap : null);
}

// Once a minute per person. Returns 0 when they may, else the seconds to wait.
export function refreshWait(who, now = Date.now()) {
  const wait = REFRESH_GAP - (now - (refreshes.get(who) || 0));
  return wait > 0 ? Math.ceil(wait / 1000) : 0;
}
export function noteRefresh(who, now = Date.now()) {
  refreshes.set(who, now);
  if (refreshes.size > 200) for (const [k, v] of refreshes) if (now - v > REFRESH_GAP) refreshes.delete(k);
}
// Tests only: forget what was seen (a new look is made next time)
export function forgetAccountCache() { cache = null; inflight = null; lastGood = null; refreshes.clear(); savedAfter = Date.now(); }
let savedAfter = 0;   // tests only: a saved look from before the last forgetAccountCache() is not used

// After a button changed a campaign in Meta, the kept look is brought in line (no new look: that would be 31 days of results for every campaign). what = { status?, units?: [{ id, to }] }
// The saved look is brought in line too, so every copy of Ops shows the change (returns once it is saved; callers may await it).
export async function noteChange(metaId, what) {
  if (!cache?.snap && !lastGood?.snap) { const saved = await savedLook().catch(() => null); if (saved) { cache = { key: accountKey(), snap: saved }; lastGood = { key: accountKey(), snap: saved }; } }
  apply(metaId, what);
  const snap = lastGood?.snap || cache?.snap;
  if (snap) await saveLook(snap);
}
function apply(metaId, what) {
  for (const k of new Set([cache?.snap, lastGood?.snap].filter(Boolean))) {
    const c = (k.campaigns?.data || []).find(x => x.id === metaId);
    if (c && what.status) { c.status = what.status; c.effective_status = what.status; }
    if (what.campaign && k.campaigns?.data && !k.campaigns.data.some(x => x.id === what.campaign.id)) k.campaigns.data.push({ ...what.campaign });   // a new campaign made from Ads › Build
    if (what.added && !(k.adsets?.data || []).some(x => x.id === what.added.id)) {   // a new ad set made from Ad Campaigns › Live in Meta: shown at once, its numbers come with the next hourly check
      const a = what.added; if (k.adsets?.data) k.adsets.data.push({ id: a.id, name: a.name, campaign_id: a.campaign_id, status: a.status, effective_status: a.status, ...(a.daily_cents ? { daily_budget: String(a.daily_cents) } : {}) });
    }
    if (what.adset) { const s = (k.adsets?.data || []).find(x => x.id === what.adset.id); if (s) { s.status = what.adset.status; s.effective_status = what.adset.status; } }
    for (const u of what.units || []) {
      if (c && u.id === c.id) c.daily_budget = String(u.to);
      const a = (k.adsets?.data || []).find(x => x.id === u.id && x.campaign_id === metaId);
      if (a) a.daily_budget = String(u.to);
    }
  }
}

// ---- Turning what Meta said into rows (pure)
const STATUS = {
  ACTIVE: ['active', 'Active', 'good'], WITH_ISSUES: ['active', 'Active, with an issue', 'warn'], IN_PROCESS: ['review', 'Being set up', 'calm'],
  PAUSED: ['paused', 'Paused', 'calm'], CAMPAIGN_PAUSED: ['paused', 'Paused', 'calm'], ADSET_PAUSED: ['paused', 'Paused', 'calm'],
  ARCHIVED: ['archived', 'Archived', 'calm'], DELETED: ['deleted', 'Deleted', 'calm'],
};
const kindOf = objective => (/LEAD/i.test(objective || '') ? 'lead' : /SALES|CONVERSIONS|CATALOG/i.test(objective || '') ? 'purchase' : 'other');
const NO_END = /^Running with no end date/;

function windowsOf(rows, today) {
  const sum = (from) => rows.filter(r => r.date >= from && r.date < today).reduce((w, r) => ({ spend_cents: w.spend_cents + r.spend_cents, purchases: w.purchases + r.purchases, leads: w.leads + r.leads, revenue_cents: w.revenue_cents + r.revenue_cents }), { spend_cents: 0, purchases: 0, leads: 0, revenue_cents: 0 });
  return { d7: sum(addDays(today, -7)), d30: sum(addDays(today, -30)) };
}

export function buildRows(snap, { cfg = DEFAULT_CONFIG, ops = [], now = new Date() } = {}) {
  const tz = snap.tz || NY, today = snap.today || dayIn(now, tz), t = now.getTime();
  const opsBy = new Map(ops.filter(o => o.meta_campaign_id && !String(o.meta_campaign_id).startsWith('dryrun-')).map(o => [o.meta_campaign_id, o]));
  const ev = evaluate({ account: { ok: false }, campaigns: snap.campaigns, adsets: snap.adsetsOk ? snap.adsets : { ok: false }, issues: null, acct: { ok: false },
    camp: snap.insightsOk ? { ok: true, rows: snap.insights.rows } : { ok: true, rows: [] }, pixel: null, ops, tz, today }, cfg, now);
  const flagged = new Map(ev.flagged.map(f => [f.id, f.problems]));
  const byCamp = new Map();
  for (const r of snap.insightsOk ? snap.insights.rows : []) { if (!byCamp.has(r.campaign_id)) byCamp.set(r.campaign_id, []); byCamp.get(r.campaign_id).push(r); }
  const sets = snap.adsetsOk ? snap.adsets.data || [] : [];
  const day = iso => (iso ? dayIn(iso, tz) : '');
  const rows = (snap.campaigns.data || []).map(c => {
    const eff = c.effective_status || c.status, [key0, word0, tone0] = STATUS[eff] || ['other', String(eff || 'Unknown').toLowerCase().replace(/[^a-z ]+/g, ' ').trim().replace(/^./, x => x.toUpperCase()), 'calm'];
    const ended = c.stop_time && Date.parse(c.stop_time) < t - 2 * HOUR && key0 !== 'active' && key0 !== 'archived' && key0 !== 'deleted';
    const [key, word, tone] = ended ? ['ended', 'Ended', 'calm'] : [key0, word0, tone0];
    const live = sets.filter(s => s.campaign_id === c.id && s.effective_status === 'ACTIVE'), setBudget = live.reduce((n, s) => n + (Number(s.daily_budget) || 0), 0);
    const budget = Number(c.daily_budget) ? { kind: 'daily', cents: Number(c.daily_budget) } : Number(c.lifetime_budget) ? { kind: 'lifetime', cents: Number(c.lifetime_budget) }
      : setBudget ? { kind: 'daily', cents: setBudget, on_ad_sets: true } : null;
    const kind = kindOf(c.objective), w = snap.insightsOk ? windowsOf(byCamp.get(c.id) || [], today) : { d7: null, d30: null };
    const plan = budgetPlan(c, snap.adsetsOk ? sets.filter(x => x.campaign_id === c.id) : null);   // what the buttons may do, and what the page looked like when it was opened (sent back, so a change made in Meta since is noticed)
    const o = opsBy.get(c.id), mine = (k) => (w[k] ? { ...w[k], results: resultsOf(kind, w[k]), ret: returnOf(kind, w[k]) } : null);
    return {
      id: c.id, name: c.name || 'Unnamed campaign', objective: c.objective || '', kind, status: key, status_word: word, status_tone: tone, effective_status: eff,
      made_in_ops: !!o, ops_id: o?.id || '', budget, start: day(c.start_time), end: day(c.stop_time), no_end: !c.stop_time,
      act: { pause: c.status === 'ACTIVE', resume: c.status === 'PAUSED', budget: plan, seen: { status: c.status, units: plan.units.map(u => ({ id: u.id, cents: u.cents })) } },
      d7: mine('d7'), d30: mine('d30'), needs: [...new Set((flagged.get(c.id) || []).filter(p => snap.adsetsOk || !NO_END.test(p)))], manager_url: managerUrl(c.id),
    };
  });
  rows.sort((a, b) => (b.d30?.spend_cents || 0) - (a.d30?.spend_cents || 0) || a.name.localeCompare(b.name));
  return rows;
}

// ---- What the API sends. who = the person's email (for the once-a-minute Refresh rule).
export async function accountView({ refresh = false, who = '', now = new Date(), all = true } = {}) {
  let throttled = 0;
  if (refresh) { throttled = refreshWait(who, now.getTime()); if (!throttled) noteRefresh(who, now.getTime()); }
  const { snap, cached } = await snapshot({ force: refresh && !throttled, now });
  const out = { status: { state: snap.state, as_of: new Date(snap.at).toISOString(), cached, message: snap.message || '', reason: snap.reason || '', notes: snap.notes || [], stale: false }, rows: [], totals: null };
  if (throttled) out.status.refresh_wait = throttled;
  if (snap.state === 'not_connected') return out;
  const use = snap.state === 'error' ? (lastGood && lastGood.key === accountKey() ? lastGood.snap : null) : snap;
  if (!use) return out;
  if (use !== snap) { out.status.stale = true; out.status.as_of = new Date(use.at).toISOString(); }
  let cfg = DEFAULT_CONFIG, ops = [];
  try { cfg = await getConfig(); } catch { /* the safety net's own thresholds; the starting values are used when they can't be read */ }
  try { if (await adsTablesExist()) ops = await peekRows('campaigns', {}, { limit: 500 }); } catch { /* no Ads database: nothing is marked "Made in Ops" */ }
  out.rows = buildRows(use, { cfg, ops, now });
  try { const ad = await readAdoption(); for (const r of out.rows) r.under_ops = r.made_in_ops ? 'ops' : ad.campaigns[r.id]?.mode || 'none'; } catch { for (const r of out.rows) r.under_ops = r.made_in_ops ? 'ops' : ''; }   // "Under Ops' rules": the chip on each row
  out.totals = sumRows(out.rows);
  out.status.tz = use.tz || NY;
  // Old campaigns (most of a long-lived account) are left out unless asked for: nothing running, nothing spent in 30 days, nothing to look at, not Ops' own,
  // and its last date (end, else start) more than a year ago. They are counted, so the page can offer them.
  const cut = addDays(use.today || dayIn(now, use.tz || NY), -365);
  const older = r => !['active', 'review'].includes(r.status) && !(r.d30?.spend_cents > 0) && !r.needs.length && !r.made_in_ops && (!r.under_ops || r.under_ops === 'none') && (r.end || r.start || '0') < cut;
  out.older_count = out.rows.filter(older).length;
  if (!all) out.rows = out.rows.filter(r => !older(r));
  out.showing_all = !!all;
  return out;
}
