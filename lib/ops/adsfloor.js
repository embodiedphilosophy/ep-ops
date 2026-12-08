// What the revenue floor needs from the ads (lib/ops/floormath.js does the sums): how much the ads have brought in this month so far, the last 7 full days' revenue and spend, and the return.
// READ ONLY: Meta's results for the whole account (one paged read of daily campaign results, kept in this process for 10 minutes), the real sales Kit and Circle report (adsrealsales.js),
// and the campaign tags saved in the dashboard (Ops-built campaigns and adopted ones). Nothing is written to Meta, Kit, Circle or any sheet.
//
// THE SOURCE RULE: a campaign whose sales can be matched to it (it has its own campaign tag, no other campaign shares it, and Kit or Circle purchases arrive tagged) counts at its REAL sales;
// every other campaign counts at Meta's reported purchase value. One campaign never uses both, and Kit and Circle are never added together (the larger counts), exactly as the morning rules do.
// Only sales campaigns count (goal Purchase): sign-up, traffic and awareness campaigns are not judged on return, so they are left out of the revenue, the spend and the return.
import { getAccountInsights, listAllCampaigns, hasToken } from './meta-ads.js';
import { savedLook } from './adsaccount.js';
import { inferGoal, readAdoption } from './adsadoptstore.js';
import { adsTablesExist, listRows } from './adsstore.js';
import { readRealSales, realFor, tagCounts } from './adsrealsales.js';
import { readSettingValue, writeSetting } from './alerts.js';
import { addDays } from './adssync.js';
import { BASES } from './floormath.js';

const KEY = 'revenue_floor', TTL = 10 * 60e3;
const memo = new Map();

// ---- The one small setting: which break-even the floor uses (a director chooses it on Business › Forecast)
export async function getFloorBasis() { const v = await readSettingValue(KEY, {}); return BASES.includes(v?.basis) ? v.basis : 'bare'; }
export async function saveFloorBasis(basis, who, log = async () => {}) {
  if (!BASES.includes(basis)) throw Object.assign(new Error('Choose the bare minimum or the target.'), { user: true });
  const have = await getFloorBasis();
  if (have === basis) return { basis, changed: false };
  await writeSetting(KEY, { basis }, who);
  const word = b => (b === 'bare' ? 'bare minimum' : 'target');
  await log(who, 'Business: Forecast', 'The revenue floor', 'What the floor uses as the revenue needed', word(have), word(basis));
  forgetFloorReads();
  return { basis, changed: true };
}
export const forgetFloorReads = () => memo.clear();

// ---- Pure: daily Meta results + the real sales -> the two readings the floor uses.
//   rows: [{ date, campaign_id, spend_cents, revenue_cents, purchases }]  goalOf: (campaignId) => 'Purchase' | other | undefined  tagOf: (campaignId) => campaign tag or ''
//   sales: readRealSales() or null  tags: tagCounts()  month: 'YYYY-MM'  today: 'YYYY-MM-DD'
export function adFactsFrom({ rows, goalOf, tagOf, sales, tags, month, today }) {
  const windows = { mtd: [`${month}-01`, today], last7: [addDays(today, -7), addDays(today, -1)] }, ids = [...new Set(rows.map(r => r.campaign_id))];
  const out = {};
  for (const [name, [from, to]] of Object.entries(windows)) {
    let revenue = 0, spend = 0, real = 0, meta = 0; const days = new Set();
    for (const id of ids) {
      const mine = rows.filter(r => r.campaign_id === id && r.date >= from && r.date <= to), t = mine.reduce((n, r) => ({ spend: n.spend + r.spend_cents, revenue: n.revenue + r.revenue_cents, purchases: n.purchases + r.purchases }), { spend: 0, revenue: 0, purchases: 0 });
      if (!t.spend && !t.revenue) continue;
      const goal = goalOf(id);
      if (goal !== undefined && goal !== 'Purchase') continue;   // sign-up, traffic and awareness campaigns are not judged on return
      const r = sales ? realFor({ sales, campaign: { utm: { utm_campaign: tagOf(id) } }, tags, from, to, meta: { spend_cents: t.spend, revenue_cents: t.revenue, purchases: t.purchases } }) : null;
      if (r?.attributable) { revenue += r.cents; real++; } else { revenue += t.revenue; meta++; }
      spend += t.spend;
      for (const x of mine) if (x.spend_cents > 0) days.add(x.date);
    }
    out[name] = { revenue_cents: revenue, spend_cents: spend, source: real && meta ? 'mixed' : real ? 'real_sales' : meta ? 'meta' : 'none', real_campaigns: real, meta_campaigns: meta, days_with_spend: days.size };
  }
  return { ok: true, reason: '', mtd: out.mtd, last7: out.last7, window: { from: windows.last7[0], to: windows.last7[1] } };
}

const NOT_CONNECTED = 'Meta isn’t connected yet, so Ops can’t read what the ads have brought in.';
const FAILED = 'Ops couldn’t read the ads from Meta just now, so there is no ad pace to go on. Try again in a few minutes.';

// → { ok, reason, mtd, last7, window, notes } (never throws). month/today: the current month and day (New York).
export async function loadAdFacts({ month, today, now = new Date(), fresh = false } = {}) {
  const key = `${month}|${today}`, hit = memo.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.v;
  const v = await read({ month, today, now, fresh });
  memo.set(key, { at: Date.now(), v });
  return v;
}
async function read({ month, today, now, fresh = false }) {
  if (!hasToken()) return { ok: false, reason: NOT_CONNECTED };
  const since = [`${month}-01`, addDays(today, -7)].sort()[0];
  // The look of the ad account saved within the last hour (Ads › Campaigns, lib/ops/adsaccount.js) when it covers these days; else (and always for a fresh read) Meta is asked
  const saved = fresh ? null : await savedLook().catch(() => null), useSaved = saved?.insightsOk && saved.campaigns?.ok && saved.since && saved.since <= since;
  const [ins, camps] = useSaved
    ? [{ ok: true, rows: saved.insights.rows.filter(r => r.date >= since && r.date <= today), truncated: !!saved.insights.truncated }, saved.campaigns]
    : await Promise.all([getAccountInsights({ level: 'campaign', since, until: today }).catch(() => ({ ok: false })), listAllCampaigns().catch(() => ({ ok: false }))]);
  if (ins.notConnected) return { ok: false, reason: NOT_CONNECTED };
  if (!ins.ok) return { ok: false, reason: FAILED };
  const notes = [];
  if (ins.truncated) notes.push('There were more ad results than could be read in one go, so the totals may be a little short.');
  const goals = new Map(camps.ok ? (camps.data || []).map(c => [String(c.id), inferGoal(c.objective).goal || 'Other']) : []);
  if (!camps.ok) notes.push('Ops couldn’t read which campaigns aim for sales, so every campaign with results is counted.');
  // campaign tags: Ops-built campaigns and adopted ones (saved in the dashboard). Without them real sales can't be matched and Meta's number is used.
  const tagBy = new Map(), pool = [];
  try {
    if (await adsTablesExist()) for (const c of await listRows('campaigns')) if (c.meta_campaign_id && c.utm?.utm_campaign) { tagBy.set(String(c.meta_campaign_id), String(c.utm.utm_campaign).trim().toLowerCase()); pool.push({ meta_campaign_id: c.meta_campaign_id, utm: c.utm }); }
    const adopt = await readAdoption();
    for (const r of Object.values(adopt.campaigns || {})) if (r.tag && r.mode !== 'none' && !tagBy.has(String(r.id))) { tagBy.set(String(r.id), String(r.tag).trim().toLowerCase()); pool.push({ meta_campaign_id: r.id, utm: { utm_campaign: r.tag } }); }
  } catch { notes.push('The dashboard’s own campaign list couldn’t be read, so sales can’t be matched to campaigns and Meta’s number is used.'); }
  const rows = ins.rows.map(r => ({ ...r, campaign_id: String(r.campaign_id) }));
  const needSales = rows.some(r => tagBy.has(r.campaign_id)), sales = needSales ? await readRealSales({ now, cache: new Map() }) : null;
  if (needSales && !sales?.readable) notes.push('Real sales (Kit and Circle) couldn’t be read, so Meta’s number is used for every campaign.');
  const facts = adFactsFrom({ rows, goalOf: id => goals.get(id), tagOf: id => tagBy.get(id) || '', sales: sales?.readable ? sales : null, tags: tagCounts(pool), month, today });
  return { ...facts, notes };
}
