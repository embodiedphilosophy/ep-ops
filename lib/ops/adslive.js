// Ad Campaigns › Live in Meta: what is running in the real ad account, and is it working. Campaign → ad set, with spend, results and return over a chosen stretch, what the morning rules say about
// each running ad set, and the hands-on buttons (lib/ops/adsmanual.js). It only READS: the look the hourly safety net saves (lib/ops/adsaccount.js: campaigns, ad sets, 30 days of
// campaign and ad-set results), so opening the page never waits on Meta. When there is no saved look yet it makes one (the same look Ads › Campaigns makes).
//
// What is shown by default: campaigns running now, being set up, flagged by the safety net, or that spent in the last 30 days. Everything else (paused or ended and quiet for a month)
// appears with "Show paused and ended" (within a year) or by searching its name.
import { savedLook, currentLook, accountView } from './adsaccount.js';
import { addDays } from './adssync.js';
import { dayIn } from './adswatch.js';
import { listChanges } from './adsmanual.js';
import { isLive } from './meta-ads.js';
import { makeAgentMode } from './adsrules.js';
import { RULE_DEFAULTS } from './adsplan.js';
import { RAISE_PCT, SET_CEILING_CENTS } from './adsaccountmath.js';
import { readConversionValues, conversionCents, conversionWords, DEFAULT_VALUES } from './adsconversions.js';

const NY = 'America/New_York', DAY = 86400e3;
export const WINDOWS = { today: 'Today so far', 3: 'Last 3 days', 7: 'Last 7 days', 30: 'Last 30 days' };
// The morning rules, as the page explains them (Make's Ad Agent uses the same lines since 8 Dec 2026). Leads are judged on cost per lead.
export const RULES = { pause_below: RULE_DEFAULTS.Purchase.off_threshold, raise_at: RULE_DEFAULTS.Purchase.raise_threshold, min_spend_cents: 4000, no_sale_cents: 7500, min_purchases: 3,
  lead_raise_at_cents: Math.round(RULE_DEFAULTS.Lead.raise_threshold * 100), lead_off_above_cents: Math.round(RULE_DEFAULTS.Lead.off_threshold * 100), pct: RAISE_PCT, ceiling_cents: SET_CEILING_CENTS };
const RUNNING = ['ACTIVE', 'WITH_ISSUES', 'IN_PROCESS'];

const zero = () => ({ spend_cents: 0, purchases: 0, revenue_cents: 0, leads: 0, registrations: 0, trials: 0 });
const add = (w, r) => ({ spend_cents: w.spend_cents + (r.spend_cents || 0), purchases: w.purchases + (r.purchases || 0), revenue_cents: w.revenue_cents + (r.revenue_cents || 0), leads: w.leads + (r.leads || 0),
  registrations: w.registrations + (r.registrations || 0), trials: w.trials + (r.trials || 0) });
// The rows of a stretch: 'today' is today so far; a number of days is that many whole days before today (Meta's own "last N days")
export function inWindow(rows, win, today) {
  const from = win === 'today' ? today : addDays(today, -Number(win)), to = win === 'today' ? addDays(today, 1) : today;
  return rows.filter(r => r.date >= from && r.date < to).reduce(add, zero());
}
export const kindOf = objective => (/LEAD/i.test(objective || '') ? 'lead' : /SALES|CONVERSIONS|CATALOG/i.test(objective || '') ? 'purchase' : 'other');
// Return on ad spend (purchases) or cost per lead (leads), or null with too little spent to say ($5)
export function measure(kind, w) {
  if (!w || w.spend_cents < 500) return null;
  if (kind === 'purchase') return { type: 'roas', value: w.revenue_cents / w.spend_cents };
  if (kind === 'lead') return { type: 'cpl', value: w.leads ? w.spend_cents / w.leads : null };
  return null;
}

// What the morning rules say about one running ad set, judged on the three whole days before today (pure). life = its last 30 days (stands in for "spent the minimum").
// → { verdict: 'pause' | 'raise' | 'hold' | 'early' | 'ceiling' | 'not_judged', text }
// values: what a sign-up is worth (lib/ops/adsconversions.js). A sales ad set is turned off on its return WITH sign-ups counted; a raise still needs sales.
export function judge({ kind, status, dailyCents, d3, life, values = DEFAULT_VALUES }) {
  if (status !== 'ACTIVE') return null;
  const R = RULES;
  if (kind === 'other') return { verdict: 'not_judged', text: 'Not judged: the rules only look at sales and lead campaigns.' };
  if (kind === 'lead') {
    if (life.spend_cents < R.min_spend_cents) return { verdict: 'early', text: `Too early: it has spent ${usd(life.spend_cents)} of the ${usd(R.min_spend_cents)} the rules wait for.` };
    const cpl = d3.leads ? d3.spend_cents / d3.leads : null;
    if (cpl == null) return d3.spend_cents >= R.no_sale_cents ? { verdict: 'pause', text: `Pause: ${usd(d3.spend_cents)} in three days and no leads.` } : { verdict: 'hold', text: `Keep: no leads in three days yet, on ${usd(d3.spend_cents)}.` };
    if (cpl > R.lead_off_above_cents) return { verdict: 'pause', text: `Pause: ${usd(cpl)} a lead over three days, above ${usd(R.lead_off_above_cents)}.` };
    if (cpl <= R.lead_raise_at_cents) return raiseOrCeiling(dailyCents, `${usd(cpl)} a lead over three days`);
    return { verdict: 'hold', text: `Keep: ${usd(cpl)} a lead over three days.` };
  }
  const conv = values ? conversionCents(d3, values) : 0, words = conversionWords(d3);
  if (!d3.purchases && !conv && d3.spend_cents >= R.no_sale_cents) return { verdict: 'pause', text: `Pause: ${usd(d3.spend_cents)} in three days and no sale${words ? '' : ' or sign-up'}.` };
  if (life.spend_cents < R.min_spend_cents) return { verdict: 'early', text: `Too early: it has spent ${usd(life.spend_cents)} of the ${usd(R.min_spend_cents)} the rules wait for.` };
  if (d3.spend_cents < 500) return { verdict: 'hold', text: 'Keep: it has spent almost nothing in three days.' };
  const roas = d3.revenue_cents / d3.spend_cents, shown = `${roas.toFixed(2)}× over three days`, withConv = roas + conv / d3.spend_cents;
  const counted = conv ? `${withConv.toFixed(2)}× counting ${words} (worth ${usd(conv)})` : '';
  if (withConv < R.pause_below) return { verdict: 'pause', text: `Pause: ${shown}${counted ? `, ${counted}` : ''}, under ${R.pause_below}×.` };
  if (roas < R.pause_below) return { verdict: 'hold', text: `Keep: ${shown} on sales, but ${counted}, so its sign-ups keep it on. A raise still needs sales.` };
  if (roas >= R.raise_at) return d3.purchases >= R.min_purchases ? raiseOrCeiling(dailyCents, `${shown}, ${d3.purchases} sales`) : { verdict: 'hold', text: `Keep: ${shown}, but only ${d3.purchases} sale${d3.purchases === 1 ? '' : 's'} (it needs ${R.min_purchases} to raise).` };
  return { verdict: 'hold', text: `Keep: ${shown}, between ${R.pause_below}× and ${R.raise_at}×.` };
}
function raiseOrCeiling(dailyCents, why) {
  if (!dailyCents) return { verdict: 'hold', text: `Doing well (${why}); its budget is on the campaign, so the rules leave it to Meta.` };
  const to = Math.min(Math.round(dailyCents * (1 + RULES.pct / 100)), RULES.ceiling_cents);
  if (to <= dailyCents) return { verdict: 'ceiling', text: `Doing well (${why}), and already at the ${usd(RULES.ceiling_cents)} a day ceiling.` };
  return { verdict: 'raise', text: `Raise to ${usd(to)} a day: ${why}.` };
}
const usd = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });

const STATUS = { ACTIVE: ['Running', 'good'], WITH_ISSUES: ['Running, with an issue', 'warn'], IN_PROCESS: ['Being set up', 'calm'], PAUSED: ['Paused', 'calm'], CAMPAIGN_PAUSED: ['Paused with its campaign', 'calm'],
  ADSET_PAUSED: ['Paused', 'calm'], ARCHIVED: ['Archived', 'calm'], DELETED: ['Deleted', 'calm'] };
const statusOf = s => STATUS[s] || [String(s || 'Unknown').toLowerCase().replace(/_/g, ' ').replace(/^./, x => x.toUpperCase()), 'calm'];

// The page (pure, so tests can check it by hand). rows = the campaign rows Ads › Campaigns makes (lib/ops/adsaccount.js buildRows: status, needs, made in Ops, budget plan, link).
export function buildLive({ snap, rows, win = 7, all = false, q = '', now = new Date(), values = DEFAULT_VALUES }) {
  const tz = snap.tz || NY, today = snap.today && now.getTime() - snap.at < DAY ? snap.today : dayIn(now, tz);
  const campRows = snap.insights?.ok ? snap.insights.rows : [], setRows = snap.adsetInsights?.ok ? snap.adsetInsights.rows : [];
  const sets = snap.adsetsOk === false || !snap.adsets?.ok ? [] : snap.adsets.data || [];
  const by = (list, key) => { const m = new Map(); for (const r of list) { const k = r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
  const campBy = by(campRows, 'campaign_id'), setBy = by(setRows, 'adset_id'), setsOf = by(sets, 'campaign_id'), meta = new Map((snap.campaigns?.data || []).map(c => [c.id, c]));
  const since30 = addDays(today, -30), yearAgo = addDays(today, -365), needle = String(q || '').trim().toLowerCase();
  const out = [];
  for (const r of rows) {
    const c = meta.get(r.id) || {}, eff = c.effective_status || c.status || '', mine = campBy.get(r.id) || [];
    const spent30 = mine.some(x => x.date >= since30 && x.spend_cents > 0), running = RUNNING.includes(eff);
    const made30 = !!c.created_time && dayIn(c.created_time, tz) >= since30;   // a new campaign (from Ads › Build) shows while it has no ad sets or spend yet
    const current = running || spent30 || r.needs.length > 0 || (made30 && !['ARCHIVED', 'DELETED'].includes(c.status));
    const recent = (r.end || r.start || '0') >= yearAgo;
    if (needle ? !r.name.toLowerCase().includes(needle) : !(current || (all && recent))) continue;
    const kind = kindOf(r.objective), w = inWindow(mine, win, today);
    const adsets = (setsOf.get(r.id) || []).map(s => {
      const rs = setBy.get(s.id) || [], sw = inWindow(rs, win, today), d3 = inWindow(rs, 3, today), life = inWindow(rs, 30, today), [word, tone] = statusOf(s.effective_status || s.status);
      const known = !!snap.adsetInsights?.ok;   // no ad set numbers saved yet (before the first hourly check): show "—" and no verdict, never a made-up $0
      const cents = Number(s.daily_budget) || 0;
      return { id: s.id, name: s.name || 'Unnamed ad set', status: s.status, effective_status: s.effective_status || s.status, status_word: word, status_tone: tone,
        daily_cents: cents, lifetime_cents: Number(s.lifetime_budget) || 0, end: s.end_time ? dayIn(s.end_time, tz) : '',
        w: known ? { ...sw, measure: measure(kind, sw) } : null, rule: known ? judge({ kind, status: s.effective_status === 'ACTIVE' && s.status === 'ACTIVE' ? 'ACTIVE' : s.status, dailyCents: cents, d3, life, values }) : null,
        can: { pause: s.status === 'ACTIVE', resume: s.status === 'PAUSED', budget: cents > 0 }, seen: { status: s.status, cents } };
    }).filter(s => !needle && !all ? (RUNNING.includes(s.effective_status) || inWindow(setBy.get(s.id) || [], 30, today).spend_cents > 0) : true)
      .sort((a, b) => (RUNNING.includes(b.effective_status) - RUNNING.includes(a.effective_status)) || (b.w?.spend_cents || 0) - (a.w?.spend_cents || 0) || a.name.localeCompare(b.name));
    const [word, tone] = r.status === 'ended' ? ['Ended', 'calm'] : statusOf(eff);
    out.push({ id: r.id, name: r.name, kind, objective: r.objective, status: c.status || '', running, status_word: word, status_tone: tone, made_in_ops: r.made_in_ops, ops_id: r.ops_id,
      start: r.start, end: r.end, no_end: r.no_end, budget: r.budget, needs: r.needs, manager_url: r.manager_url, act: r.act,
      w: { ...w, measure: measure(kind, w) }, adsets, current });
  }
  out.sort((a, b) => (b.running - a.running) || (b.needs.length > 0) - (a.needs.length > 0) || b.w.spend_cents - a.w.spend_cents || a.name.localeCompare(b.name));
  const tot = out.reduce((t, c) => ({ ...add(t, c.w), sales_spend: t.sales_spend + (c.kind === 'purchase' ? c.w.spend_cents : 0) }), { ...zero(), sales_spend: 0 });
  const counts = { running: out.filter(c => c.running).length, adsets_running: out.reduce((n, c) => n + c.adsets.filter(s => RUNNING.includes(s.effective_status)).length, 0) };
  const hidden = needle || all ? 0 : rows.filter(r => !out.some(o => o.id === r.id) && (r.end || r.start || '0') >= yearAgo).length;
  return { today, win, campaigns: out, totals: { ...tot, roas: tot.sales_spend >= 500 ? tot.revenue_cents / tot.sales_spend : null }, counts, hidden,
    numbers_at: snap.adsetInsights?.at || snap.insights?.at || snap.at, adsets_numbers: !!snap.adsetInsights?.ok, stale: !!(snap.adsetInsights?.stale || snap.insights?.stale) };
}

// What the API sends: the saved look (up to a day old; the safety net saves one every hour), else a fresh one
export async function liveView({ win = 7, all = false, q = '', now = new Date() } = {}) {
  const w = WINDOWS[win] ? win : 7;
  const acct = await accountView({ now, all: true });   // the rows Ads › Campaigns makes (status, needs, made in Ops, budget plan), from the saved look when there is one
  const snap = (await savedLook({ maxAge: 26 * 3600e3, now })) || (await currentLook({ now }));
  const out = { status: acct.status, window: w, windows: WINDOWS, rules: RULES, live: isLive(), make_mode: await makeAgentMode().then(m => m.mode).catch(() => 'UNKNOWN'),
    rules_by: await import('./adsrulesby.js').then(m => m.readRulesBy()).then(r => r.by).catch(() => 'make') };
  if (!snap || !acct.rows?.length) return { ...out, campaigns: [], totals: null, counts: { running: 0, adsets_running: 0 }, hidden: 0, changes: [] };
  return { ...out, ...buildLive({ snap, rows: acct.rows, win: w, all, q, now, values: await readConversionValues().catch(() => DEFAULT_VALUES) }), changes: (await listChanges(now).catch(() => [])).slice(0, 12) };
}
