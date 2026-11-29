// Room to widen: which running offers look strong enough to try on more audiences, and which audiences in the Audience library have not been tried with that offer yet.
// Pure (no database, no Meta): lib/ops/forecastopps.js loads the rows and calls this. Information only: the one button it feeds makes a NEW PAUSED DRAFT for a person to review.
//
// ORDER: by how strong the evidence is, not by the return alone. A return backed by more real purchases is stronger evidence than a higher return on a few: more purchases first, then the higher
// adjusted return, then the name. `strength` says it in a word (Strong: at least four times the purchases the checks need; Good: twice; Early: fewer). The revenue floor stands beside this list (lib/ops/floormath.js).
//
// A campaign is listed when ALL of these hold (the same numbers the morning rules use):
//   - it is running and its goal is a purchase goal;
//   - its adjusted return over the last 14 full days (Meta's number, lowered to what real sales back up: lib/ops/adsrealsales.js `judge`) is at least its own raise line;
//   - it spent at least MIN_SPEND_CENTS and made at least MIN_PURCHASES in that time (lib/ops/insightsverify.js);
//   - it is not already at its budget ceiling on every ad set that is on;
//   - the Audience library holds audiences (not Retired) that no campaign of the same launch has used yet.
import { MIN_SPEND_CENTS, MIN_PURCHASES } from './insightsverify.js';
import { addDays } from './adssync.js';

export const WINDOW = 14;
const strengthOf = purchases => (purchases >= 4 * MIN_PURCHASES ? 'Strong' : purchases >= 2 * MIN_PURCHASES ? 'Good' : 'Early');
const RANK = { Proven: 3, Promising: 2, 'Not tested': 1 };
const x2 = v => `${+Number(v).toFixed(2)}×`;
const usd = c => `$${((c || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

// campaigns, adsets, rules (rows with campaign_id), results (ads_results rows), real (the stored real-sales reading or null), audiences, audienceResults (rows with audience_id, campaign_id)
export function opportunities({ campaigns, adsets, rules, results, real, audiences, audienceResults, today, max = 5 }) {
  const from = addDays(today, -WINDOW), to = addDays(today, -1), out = [];
  const usedBy = new Map();   // audience id -> the launches (and campaigns) it ran in
  for (const r of audienceResults) { const c = campaigns.find(x => x.id === r.campaign_id); (usedBy.get(r.audience_id) || usedBy.set(r.audience_id, new Set()).get(r.audience_id)).add(c?.launch_id || c?.id || r.campaign_id); }
  for (const c of campaigns.filter(x => x.status === 'live' && x.goal === 'Purchase')) {
    const rule = rules.find(r => r.campaign_id === c.id); if (!rule || rule.metric === 'cpl') continue;
    const rows = results.filter(r => r.campaign_id === c.id && !r.ad_id && r.date >= from && r.date <= to);
    const t = rows.reduce((n, r) => ({ spend: n.spend + r.spend_cents, revenue: n.revenue + r.revenue_cents, purchases: n.purchases + r.purchases }), { spend: 0, revenue: 0, purchases: 0 });
    if (t.spend < MIN_SPEND_CENTS || t.purchases < MIN_PURCHASES) continue;
    const rc = real?.readable ? real.campaigns?.[c.id] : null;
    if (!rc?.attributable) continue;   // Meta's number alone is never enough to widen anything
    const meta = Math.round((t.revenue / t.spend) * 100) / 100, factor = rc.meta_roas > 0 ? Math.min(1, (rc.real_roas || 0) / rc.meta_roas) : 1, adjusted = Math.round(meta * factor * 100) / 100;
    if (adjusted < rule.raise_threshold) continue;
    const mine = adsets.filter(a => a.campaign_id === c.id && a.status !== 'off' && a.meta_adset_id);
    const atCeiling = mine.length > 0 && mine.every(a => { const cap = a.budget_ceiling_cents || rule.ceiling_cents || 0; return cap > 0 && a.daily_budget_cents >= cap; });
    if (atCeiling) continue;
    const offer = c.launch_id || c.id, inUse = new Set(adsets.filter(a => a.campaign_id === c.id).map(a => a.audience_id));
    const candidates = audiences.filter(a => a.standing !== 'Retired' && !inUse.has(a.id) && !(usedBy.get(a.id)?.has(offer) || usedBy.get(a.id)?.has(c.id)))
      .sort((p, q) => (RANK[q.standing] || 0) - (RANK[p.standing] || 0) || p.name.localeCompare(q.name)).slice(0, max).map(a => ({ id: a.id, name: a.name, standing: a.standing }));
    if (!candidates.length) continue;
    out.push({ campaign_id: c.id, offer: c.name, strength: strengthOf(t.purchases), adjusted_return: adjusted, meta_return: meta, raise_line: rule.raise_threshold, spend_cents: t.spend, purchases: t.purchases, window: { from, to }, candidates,
      evidence: `${strengthOf(t.purchases)} evidence. Over the last ${WINDOW} days it spent ${usd(t.spend)} and made ${t.purchases} purchases, returning ${x2(adjusted)} once real sales are counted (Meta says ${x2(meta)}); its raise line is ${x2(rule.raise_threshold)}.` });
  }
  return out.sort((a, b) => b.purchases - a.purchases || b.adjusted_return - a.adjusted_return || a.offer.localeCompare(b.offer));
}
