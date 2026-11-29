// Ads › Suggestions: states, loading and the page's answer. The rules themselves are in adsqueuemath.js (pure, so tests can check them by hand).
import { MIN_SPEND_CENTS, MIN_PURCHASES } from './insightsverify.js';
import { WINDOW } from './forecastwiden.js';
import { adsTablesExist, listRows, listResults, resultTotals, peekRows, createRow, updateRow } from './adsstore.js';
import { readRealState } from './adsrealsales.js';
import { nyDate, addDays } from './adssync.js';
import { launchRows } from './launches.js';
import { historyView } from './adshistory.js';
import { creativeView } from './adscreative.js';
import { customersView } from './adscustomers.js';
import { retentionView } from './adsretention.js';
import { currentFloor } from './forecast.js';
import { adsViewOf } from './floormath.js';
import { dbReason } from './adsdb.js';
import { SNOOZE_DAYS, LAUNCH_AHEAD_DAYS, DISMISS_REASONS, buildQueue, floorLine, isEnded } from './adsqueuemath.js';

export { dbReason };
const usd = c => `$${((c || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

// ---- State rows (ads_settings, one per suggestion)
const KEY = id => `suggestion:${id}`;
export async function readStates() {
  const out = {};
  try { for (const r of await peekRows('settings', {}, { limit: 2000 })) if (r.key.startsWith('suggestion:')) out[r.key.slice(11)] = r.value || {}; } catch { /* no table yet: nothing has a state */ }
  return out;
}
export async function saveState(id, patch, who) {
  const have = (await peekRows('settings', { key: KEY(id) }, { limit: 1 }))[0], value = { ...(have?.value || {}), ...patch };
  if (have) await updateRow('settings', have.id, { value, updated_by: who }); else await createRow('settings', { key: KEY(id), value, updated_by: who });
  return value;
}
export async function dismissSuggestion(id, reason, who, now = new Date()) {
  const have = (await readStates())[id];
  if (have && ['built', 'launched'].includes(have.state)) throw Object.assign(new Error('A draft was already made from this one, so it can’t be dismissed. Delete the draft first if you don’t want it.'), { user: true });
  return saveState(id, { state: 'dismissed', dismissed_at: now.toISOString(), dismissed_by: who, reason: DISMISS_REASONS.some(r => r[0] === reason) ? reason : '' }, who);
}
export async function restoreSuggestion(id, who) { return saveState(id, { state: 'suggested', dismissed_at: '' }, who); }

// ---- Loading what the cards are made from. Every source is optional: one that can't be read adds a plain note and the others still work.
const within = (p, ms) => Promise.race([Promise.resolve(p), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
async function loadQuiz(today) {
  const R = await import('./reportdata.js'); if (!R.reportConfigured()) return null;
  const a = await R.archetypeCounts({ since: addDays(today, -90), until: addDays(today, 1) });
  return a?.ok ? { total: a.total, archetypes: a.archetypes } : null;
}
export async function loadInputs({ now = new Date() } = {}) {
  const today = nyDate(now), notes = [], inp = { today, campaigns: [], adsets: [], rules: [], results: [], life: {}, real: null, audiences: [], audienceResults: [], launches: [], findings: null, creative: null, customers: null, retention: null, quiz: null, outside: [], states: {}, floor: null };
  const [launches, floor, quiz] = await Promise.all([
    within(launchRows(), 12000).catch(() => { notes.push('The launches couldn’t be read just now, so no new-campaign suggestions are shown.'); return []; }),
    within(currentFloor(), 15000).then(adsViewOf).catch(() => null),
    within(loadQuiz(today), 6000).catch(() => null)]);
  Object.assign(inp, { launches, floor, quiz });
  if (await adsTablesExist()) {
    const campaigns = await listRows('campaigns', {}, { limit: 2000 }), live = campaigns.filter(c => c.status === 'live' && c.goal === 'Purchase' && !isEnded(c, today));
    const [adsets, rules, audiences, audienceResults, real, totals, findings, creative, customers, retention, outside, states] = await Promise.all([
      listRows('adsets', {}, { limit: 2000 }), listRows('rules', {}, { limit: 2000 }), listRows('audiences', {}, { limit: 2000 }), listRows('audience_results', {}, { limit: 5000 }), readRealState(), resultTotals({}),
      within(historyView(), 8000).catch(() => null), within(creativeView(), 8000).catch(() => null), within(customersView(), 8000).catch(() => null), within(retentionView(), 8000).catch(() => null),
      peekRows('outside_suggestions', {}, { limit: 40 }).catch(() => []), readStates()]);
    const life = {}; for (const t of totals) { const l = life[t.campaign_id] ||= { spend_cents: 0, revenue_cents: 0, purchases: 0 }; l.spend_cents += t.spend_cents; l.revenue_cents += t.revenue_cents; l.purchases += t.purchases; }
    const results = (await Promise.all(live.map(c => listResults(c.id, addDays(today, -WINDOW)).catch(() => [])))).flat();
    const week = outside.map(r => r.week_start).sort().pop();
    Object.assign(inp, { campaigns, adsets, rules, audiences, audienceResults, real, life, results, findings, creative, customers, retention, outside: outside.filter(r => r.week_start === week), states });
    if (!findings?.exists) notes.push('What we’ve learned has nothing yet, so it adds no evidence.');
    if (!real) notes.push('Real sales haven’t been read yet (the hourly safety net writes them), so widening is held back: Meta’s number alone is never enough to widen anything.');
  }
  return { inp, notes };
}
// → everything the page shows. Never throws: no database is a plain reason.
export async function suggestionsView({ now = new Date() } = {}) {
  let loaded;
  try { loaded = await loadInputs({ now }); } catch (e) { return { ok: false, db: false, reason: dbReason(e), cards: [], hidden: [], notes: [], floor: null }; }
  const { inp, notes } = loaded, q = buildQueue(inp), open = q.cards.filter(c => c.status === 'suggested');
  return { ok: true, today: inp.today, cards: q.cards, hidden: q.hidden, notes, floor: inp.floor, floor_line: floorLine(inp.floor), reasons: DISMISS_REASONS.map(([k, l]) => ({ key: k, label: l })),
    empty: open.length ? '' : `Nothing to suggest right now: no running offer is strong enough to widen (it needs a return at or above its raise line, at least ${usd(MIN_SPEND_CENTS)} spent and ${MIN_PURCHASES} purchases, with real sales matching), no launch has its ads starting in the next ${LAUNCH_AHEAD_DAYS} days without a campaign, and no finished campaign did well enough to run again.`,
    db: true };
}
