// Ads › Autonomy, Build 2: ADOPTING campaigns made outside Ops (Ads Manager, Make's Ad Agent) into Ops' rules.
//
// A director picks, per campaign in the real Meta account, one of three modes: Not adopted | Recommend only | On. Adopting starts at Recommend only. What is saved is in
// lib/ops/adsadoptstore.js (two rows of ads_settings, keyed by the Meta campaign id). This file is the doing: changing a mode, the rule numbers and the campaign tag (each written to the
// Ads action history and the Change Log, with who and when), and turning what the hourly sync saw into the same shapes the morning rules already judge (buildUnit), so ONE function
// (decideCampaign in adsrules.js) decides for Ops-made and adopted campaigns alike. Nothing here calls Meta; nothing here changes Meta.
import { createRow, listRows, listResults, resultTotals } from './adsstore.js';
import { nyDate, addDays } from './adssync.js';
import { readAdoption, writeAdoption, readAdoptState, inferGoal, defaultRule, MODES, MODE_WORD } from './adsadoptstore.js';

const user = m => Object.assign(new Error(m), { user: true });
const FRESH_HOURS = 6;   // the sync's reading of a campaign is trusted for this long; older than that, the rules leave the campaign alone

const history = (rec, at, by, what, from, to) => { rec.history = [{ at, by, what, from, to }, ...(rec.history || [])].slice(0, 40); };
const note = (who, id, kind, detail, before, after) => createRow('actions', { campaign_id: id, kind, by: who, dry_run: false, detail, before, after }).catch(() => {});

// ---- The campaign tag: the utm_campaign that real sales carry (lib/ops/adsrealsales.js). Lower case, no spaces.
export const cleanTag = v => String(v ?? '').trim().toLowerCase();
export const validTag = t => !t || /^[a-z0-9][a-z0-9_.\-]{1,79}$/.test(t);
// Other campaigns that use the same tag (adopted ones here; the caller adds Ops-made ones), so a shared tag can be said plainly
export const tagUsers = (adoption, tag, exceptId) => (tag ? Object.values(adoption.campaigns).filter(c => c.id !== exceptId && cleanTag(c.tag) === tag && c.mode !== 'none') : []);

// ---- Changing what is adopted. `campaign` is the row the account view shows: { id, name, objective, status, made_in_ops }.
function check(campaign) {
  if (!campaign?.id) throw user('That campaign isn’t in your Meta account.');
  if (campaign.made_in_ops) throw user(`“${campaign.name}” was made in Ops, so its rules are on its own page (Ads, then Campaigns). Nothing was changed.`);
  const g = inferGoal(campaign.objective);
  return g;
}
export async function setMode({ campaign, mode, who, confirm = false, now = new Date(), log = async () => {} }) {
  if (!MODES.includes(mode)) throw user('A campaign is Not adopted, Recommend only or On.');
  if (mode === 'on' && confirm !== true) throw user('Turning a campaign On needs your confirmation. Nothing was changed.');
  const a = await readAdoption(), at = new Date(now).toISOString(), have = a.campaigns[campaign?.id];
  const from = have?.mode || 'none';
  if (mode === 'none' && !have) return { changed: false, mode };
  if (mode !== 'none') {
    const g = check(campaign);
    if (!g.goal) throw user(`${campaign.name}: ${g.why} Nothing was adopted.`);
    if (['archived', 'deleted'].includes(campaign.status)) throw user(`“${campaign.name}” is archived in Meta, so there is nothing for the rules to look after.`);
  }
  if (from === mode) return { changed: false, mode };
  const g = inferGoal(campaign.objective ?? have?.objective);
  const rec = have || { id: campaign.id, name: campaign.name, objective: campaign.objective, goal: g.goal, rule: defaultRule(g.goal), tag: '', by: '', at: '', history: [] };
  rec.name = campaign.name || rec.name; rec.objective = campaign.objective ?? rec.objective;
  if (mode !== 'none' && g.goal && rec.goal !== g.goal) { rec.goal = g.goal; rec.rule = defaultRule(g.goal); }
  rec.mode = mode; rec.by = who; rec.at = at;
  history(rec, at, who, 'Mode', MODE_WORD[from], MODE_WORD[mode]);
  a.campaigns[rec.id] = rec;
  await writeAdoption(a, who);
  await note(who, rec.id, 'adopt_mode', `${who} set “${rec.name}” (a campaign made outside Ops) from ${MODE_WORD[from]} to ${MODE_WORD[mode]}.`, { mode: from }, { mode });
  await log(who, 'Ads: adoption', rec.name, 'Mode', MODE_WORD[from], MODE_WORD[mode]);
  return { changed: true, mode };
}

// Every campaign that is running (and was not made in Ops, and is not adopted yet) goes to Recommend only. Campaigns Ops cannot judge are listed, not adopted.
export async function adoptAllActive({ campaigns, who, confirm = false, now = new Date(), log = async () => {} }) {
  if (confirm !== true) throw user('Adopting every running campaign needs your confirmation. Nothing was changed.');
  const a = await readAdoption(), at = new Date(now).toISOString(), out = { adopted: [], skipped: [] };
  for (const c of campaigns) {
    if (c.status !== 'active' || c.made_in_ops) continue;
    const have = a.campaigns[c.id];
    if (have && have.mode !== 'none') continue;
    const g = inferGoal(c.objective);
    if (!g.goal) { out.skipped.push({ id: c.id, name: c.name, why: g.why }); continue; }
    const rec = have || { id: c.id, name: c.name, objective: c.objective, goal: g.goal, rule: defaultRule(g.goal), tag: '', by: '', at: '', history: [] };
    rec.name = c.name; rec.objective = c.objective; rec.mode = 'recommend'; rec.by = who; rec.at = at;
    history(rec, at, who, 'Mode', MODE_WORD[have?.mode || 'none'], MODE_WORD.recommend);
    a.campaigns[rec.id] = rec; out.adopted.push({ id: rec.id, name: rec.name });
  }
  if (out.adopted.length) {
    await writeAdoption(a, who);
    await note(who, 'account', 'adopt_mode', `${who} adopted ${out.adopted.length} running campaign${out.adopted.length === 1 ? '' : 's'} made outside Ops, all in Recommend only.`, { mode: 'none' }, { mode: 'recommend', count: out.adopted.length });
    for (const r of out.adopted) await note(who, r.id, 'adopt_mode', `${who} set “${r.name}” from Not adopted to Recommend only (adopt all running campaigns).`, { mode: 'none' }, { mode: 'recommend' });
    await log(who, 'Ads: adoption', 'Running campaigns made outside Ops', 'Adopted in Recommend only', '', `${out.adopted.length} campaigns`);
  }
  return out;
}

// ---- The rule numbers for one adopted campaign (a director edits them). Dollars in, cents stored.
export const RULE_FIELDS = {
  raise_threshold: ['Raise at', 'roas: a return of at least this many times the money spent; cpl: a cost per lead of at most this many dollars'],
  off_threshold: ['Turn off below', 'roas: a return under this many times; cpl: a cost per lead over this many dollars'],
  off_min_spend: ['Not before it has spent (dollars)', 'The least the ad set must have spent before it is judged'],
  raise_pct: ['Raise by (%)', ''], raise_every_hours: ['At most every (hours)', ''],
};
export async function saveRule({ id, values, who, now = new Date(), log = async () => {} }) {
  const a = await readAdoption(), rec = a.campaigns[id];
  if (!rec || rec.mode === 'none') throw user('Adopt the campaign first, then its numbers can be changed.');
  const next = { ...rec.rule }, at = new Date(now).toISOString(), cpl = rec.rule.metric === 'cpl', changes = [];
  const num = (k, lo, hi, label) => { const n = Number(values?.[k]); if (!Number.isFinite(n) || n < lo || n > hi) throw user(`“${label}” needs a number from ${lo} to ${hi}.`); return n; };
  if (values?.raise_threshold != null) next.raise_threshold = num('raise_threshold', 0.1, 100, 'Raise at');
  if (values?.off_threshold != null) next.off_threshold = num('off_threshold', 0.1, 100, 'Turn off below');
  if (values?.off_min_spend != null) next.off_min_spend_cents = Math.round(num('off_min_spend', 0, 100000, 'Not before it has spent') * 100);
  if (values?.raise_pct != null) next.raise_pct = Math.round(num('raise_pct', 1, 100, 'Raise by'));
  if (values?.raise_every_hours != null) next.raise_every_hours = Math.round(num('raise_every_hours', 1, 720, 'At most every'));
  if (!cpl && next.off_threshold > next.raise_threshold) throw user('The turn-off line can’t be higher than the raise line (an ad set would be turned off and raised at once).');
  if (cpl && next.off_threshold < next.raise_threshold) throw user('For cost per lead, the turn-off cost can’t be lower than the raise cost.');
  for (const k of Object.keys(next)) if (next[k] !== rec.rule[k]) changes.push(k);
  if (!changes.length) return { changed: [], rule: rec.rule };
  const show = (k, v) => (k === 'off_min_spend_cents' ? `$${(v / 100).toFixed(2).replace(/\.00$/, '')}` : k === 'raise_pct' ? `${v}%` : k === 'raise_every_hours' ? `${v} hours` : cpl ? `$${v}` : `${v}×`);
  const WORD = { raise_threshold: 'Raise line', off_threshold: 'Turn-off line', off_min_spend_cents: 'Minimum spend', raise_pct: 'Raise step', raise_every_hours: 'Time between raises' };
  for (const k of changes) { history(rec, at, who, WORD[k], show(k, rec.rule[k]), show(k, next[k])); await note(who, id, 'adopt_rule', `${who} changed ${WORD[k]} for “${rec.name}” from ${show(k, rec.rule[k])} to ${show(k, next[k])}.`, { [k]: rec.rule[k] }, { [k]: next[k] }); await log(who, 'Ads: adoption', rec.name, WORD[k], show(k, rec.rule[k]), show(k, next[k])); }
  rec.rule = next; a.campaigns[id] = rec;
  await writeAdoption(a, who);
  return { changed: changes, rule: next };
}
export async function saveTag({ id, tag, who, now = new Date(), log = async () => {} }) {
  const a = await readAdoption(), rec = a.campaigns[id], t = cleanTag(tag);
  if (!rec || rec.mode === 'none') throw user('Adopt the campaign first, then its tag can be set.');
  if (!validTag(t)) throw user('A campaign tag is letters, numbers, dots, dashes and underscores only (like cyber-week-2026), at least two characters.');
  if ((rec.tag || '') === t) return { changed: false, tag: t, shared: tagUsers(a, t, id).length > 0 };
  const at = new Date(now).toISOString(), was = rec.tag || '';
  history(rec, at, who, 'Campaign tag', was || '(none)', t || '(none)');
  rec.tag = t; a.campaigns[id] = rec;
  await writeAdoption(a, who);
  await note(who, id, 'adopt_tag', `${who} ${t ? `set the campaign tag of “${rec.name}” to ${t}` : `removed the campaign tag of “${rec.name}”`}.`, { tag: was }, { tag: t });
  await log(who, 'Ads: adoption', rec.name, 'Campaign tag', was || '(none)', t || '(none)');
  return { changed: true, tag: t, shared: tagUsers(a, t, id).length > 0 };
}

// ---- For the morning rules and the page: what the sync saw, in the shapes decideCampaign judges.
// rec: the director's record; st: the sync's state for the campaign; data: { rows (ads_results), lifetime (resultTotals), actions }.
// → { campaign, adsets, ads, rule, rows, lifetime, actions, mode, stale, why } where adsets is empty (and `why` says so) when the sync has not read the campaign lately.
export function buildUnit(rec, st, data, now = new Date()) {
  const unit = { adopted: true, mode: rec.mode, rec, adsets: [], ads: [], rule: { ...rec.rule }, rows: data.rows, lifetime: data.lifetime, actions: data.actions, why: '' };
  const old = !st || !st.ok || !st.at || (new Date(now) - new Date(st.at)) / 3600e3 > FRESH_HOURS;
  const life = Number(st?.budget?.lifetime) || 0, daily = Number(st?.budget?.daily) || 0, shared = daily > 0;
  unit.campaign = { id: rec.id, name: rec.name, goal: rec.goal, status: 'live', adopted: true, meta_campaign_id: rec.id, utm: { utm_campaign: rec.tag || '' }, budget_mode: shared ? 'campaign' : life > 0 ? 'lifetime' : 'per_adset' };
  if (old) { unit.why = !st ? 'Ops has not read this campaign from Meta yet, so it is left alone.' : `Ops couldn’t read this campaign from Meta lately${st.error ? ` (${st.error})` : ''}, so it is left alone.`; return unit; }
  if (st.status !== 'ACTIVE') { unit.why = `This campaign is ${String(st.status || 'not running').toLowerCase()} in Meta, so there is nothing to judge.`; return unit; }
  const sets = (st.sets || []).filter(s => s.status === 'ACTIVE').sort((x, y) => String(x.name).localeCompare(String(y.name)) || String(x.id).localeCompare(String(y.id)));
  unit.adsets = sets.map((s, i) => ({ id: s.id, position: i + 1, audience_name: s.name, meta_adset_id: s.id, status: 'live', daily_budget_cents: shared ? 0 : Number(s.daily_budget) || 0, budget_ceiling_cents: 0, lifetime: !shared && !(Number(s.daily_budget) > 0) && Number(s.lifetime_budget) > 0 }));
  if (shared && sets.length) {   // one shared budget: the whole campaign is judged as one (it is where the money is), and a raise goes to the campaign's own budget
    const byDay = new Map();
    for (const r of data.rows.filter(x => !x.ad_id && x.adset_id)) { const t = byDay.get(r.date) || { date: r.date, campaign_id: rec.id, adset_id: rec.id, ad_id: '', spend_cents: 0, impressions: 0, clicks: 0, purchases: 0, revenue_cents: 0, leads: 0 }; for (const f of ['spend_cents', 'impressions', 'clicks', 'purchases', 'revenue_cents', 'leads']) t[f] += r[f] || 0; byDay.set(r.date, t); }
    unit.adsets.unshift({ id: rec.id, position: 0, audience_name: 'the whole campaign', meta_adset_id: rec.id, status: 'live', daily_budget_cents: daily, budget_ceiling_cents: 0, virtual: true });
    unit.rows = [...data.rows, ...byDay.values()];
    unit.lifetime = [...data.lifetime, { adset_id: rec.id, spend_cents: data.lifetime.filter(l => l.adset_id).reduce((n, l) => n + l.spend_cents, 0) }];
  }
  if (!unit.adsets.length) unit.why = 'No ad set in this campaign is running, so there is nothing to judge.';
  return unit;
}

// Every campaign Ops looks at, ready for decideCampaign. Reads only what is saved (adoption, the sync's state, ads_results, ads_actions).
export async function loadUnits({ now = new Date(), onlyOn = false } = {}) {
  const [a, state] = await Promise.all([readAdoption(), readAdoptState()]), today = nyDate(now), since = addDays(today, -60), units = [];
  for (const rec of Object.values(a.campaigns)) {
    if (rec.mode !== 'recommend' && rec.mode !== 'on') continue;
    if (onlyOn && rec.mode !== 'on') continue;
    const [rows, lifetime, actions] = await Promise.all([listResults(rec.id, since), resultTotals({ campaignId: rec.id }), listRows('actions', { campaign_id: rec.id }, { limit: 1000 })]);
    units.push(buildUnit(rec, state.campaigns[rec.id], { rows, lifetime, actions }, now));
  }
  return { units, adoption: a, state };
}
