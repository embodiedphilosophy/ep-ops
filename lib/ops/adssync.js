// The hourly results sync (Ads PR 3). For every campaign that has been sent to Meta (paused, running or paused again) it reads Meta's results through the
// client, a day at a time for each ad set and each ad, and keeps them in ads_results. It only READS Meta (nothing here goes near the write gate) and needs only
// META_ADS_TOKEN. The same day again is the same row updated, so running it twice, or every hour, changes nothing but the numbers.
// A Meta error (a refusal, a rate limit, no network) is written on that campaign ("the last sync said ...") and the other campaigns carry on: the job never throws.
import { hasToken, getInsights, getCampaignNow, listCampaignAdSets, RATE_LIMIT_CODES } from './meta-ads.js';
import { adsTablesExist, listRows, getRow, updateRow, upsertResults, listResults } from './adsstore.js';
import { readAdoption, readAdoptState, writeAdoptState, watched } from './adsadoptstore.js';
import { readRealSales, realFor, realSummary, tagCounts } from './adsrealsales.js';
import { readRealLeads, realLeadsFor, leadsSummary } from './adsrealleads.js';

export const nyDate = (d = new Date()) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export const addDays = (date, n) => { const x = new Date(`${date}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const SENT = ['sent_paused', 'live', 'paused'];
const SLOW_DOWN = RATE_LIMIT_CODES;   // Meta's codes for "too many requests"
const say = r => (SLOW_DOWN.includes(r.code) ? 'Meta asked us to slow down. The next hourly sync will try again.' : r.notConnected ? r.error : `${r.error}`);

// dry: reads Meta and says what it would keep, writes nothing (not even the note on the campaign)
// adoptedMs: how long the reading of ADOPTED campaigns (campaigns made outside Ops that a director adopted, lib/ops/adsadopt.js) may take; it stops at that clock and carries on next hour
export async function runResultsSync({ days = 7, now = new Date(), dry = false, adoptedMs = 80000 } = {}) {
  const out = { dry, campaigns: 0, rows: 0, skippedRows: 0, errors: [] };
  if (!hasToken()) return { ...out, notConnected: true, note: 'Meta isn’t connected (no ads access key), so there is nothing to sync.' };
  if (!(await adsTablesExist())) return { ...out, note: 'No campaigns yet.' };
  const today = nyDate(now), since = addDays(today, -Math.min(Math.max(Number(days) || 7, 1), 60));
  const campaigns = (await listRows('campaigns')).filter(c => SENT.includes(c.status) && c.meta_campaign_id && !c.meta_campaign_id.startsWith('dryrun-'));
  for (const c of campaigns) {
    out.campaigns++;
    try {
      const [adsets, ads] = await Promise.all([listRows('adsets', { campaign_id: c.id }), listRows('ads', { campaign_id: c.id })]);
      const setOf = new Map(adsets.filter(a => a.meta_adset_id).map(a => [a.meta_adset_id, a.id])), adOf = new Map(ads.filter(a => a.meta_ad_id).map(a => [a.meta_ad_id, a]));
      const [bySet, byAd] = [await getInsights({ level: 'adset', since, until: today, campaignId: c.meta_campaign_id }), await getInsights({ level: 'ad', since, until: today, campaignId: c.meta_campaign_id })];
      const bad = [bySet, byAd].find(r => !r.ok);
      if (bad) { const msg = say(bad); out.errors.push({ campaign: c.id, error: msg }); if (!dry) await note(c.id, { at: new Date().toISOString(), ok: false, error: msg }); continue; }
      const rows = [];
      for (const r of bySet.rows) { const a = setOf.get(r.adset_id); if (a) rows.push({ ...r, campaign_id: c.id, adset_id: a, ad_id: '' }); else out.skippedRows++; }
      for (const r of byAd.rows) { const a = adOf.get(r.ad_id); if (a && r.date) rows.push({ ...r, campaign_id: c.id, adset_id: a.adset_id, ad_id: a.id }); else out.skippedRows++; }
      if (!dry) { await upsertResults(rows); await note(c.id, { at: new Date().toISOString(), ok: true, rows: rows.length }); }
      out.rows += rows.length;
    } catch (e) {
      out.errors.push({ campaign: c.id, error: 'The sync stopped on this campaign: ' + String(e.message || e).slice(0, 120) });
      if (!dry) await note(c.id, { at: new Date().toISOString(), ok: false, error: 'The sync stopped before it finished. The next hourly sync will try again.' }).catch(() => {});
    }
  }
  // Ad Campaigns › Rules & automation › Morning rules: every running campaign is covered (or left alone) as the one setting says, before the covered campaigns are read (lib/ops/adsrulesby.js)
  if (!dry) { try { out.rules_by = await import('./adsrulesby.js').then(m => m.reconcile({ now })).then(r => ({ by: r.by, changed: r.changed.length })); } catch (e) { console.error('ads-sync: the morning rules setting', String(e.message || e).slice(0, 120)); } }
  try { out.adopted = await syncAdopted({ now, dry, deadline: Date.now() + adoptedMs }); }
  catch (e) { out.adopted = { campaigns: 0, rows: 0, errors: [{ error: 'The reading of adopted campaigns stopped: ' + String(e.message || e).slice(0, 120) }] }; }
  return out;
}

// ---- Adopted campaigns (made outside Ops): for those a director adopted, and ONLY those, read the campaign and its ad sets (status and budgets) and the ad sets' days (7 days; 30 the first time),
// and keep the days in ads_results keyed by Meta's own ids (campaign_id and adset_id are Meta ids; no Ops row is needed). Reads only. Oldest-read first, so whatever the clock cuts off goes first next hour.
const NY_ERR = r => (SLOW_DOWN.includes(r.code) ? 'Meta asked us to slow down' : r.notConnected ? 'Meta isn’t connected' : 'Meta didn’t answer');
export async function syncAdopted({ now = new Date(), dry = false, deadline = Date.now() + 80000 } = {}) {
  const out = { campaigns: 0, rows: 0, skippedRows: 0, errors: [], stopped: '' };
  const adoption = await readAdoption(), list = watched(adoption);
  if (!list.length) return out;
  const state = await readAdoptState(), today = nyDate(now), acct = (process.env.META_AD_ACCOUNT_ID || '').trim().replace(/^act_/, '');
  list.sort((x, y) => String(state.campaigns[x.id]?.at || '').localeCompare(String(state.campaigns[y.id]?.at || '')));
  for (const rec of list) {
    if (Date.now() > deadline - 4000) { out.stopped = 'time'; break; }
    out.campaigns++;
    const prev = state.campaigns[rec.id] || {}, fail = (error, extra = {}) => { out.errors.push({ campaign: rec.id, error }); if (!dry) state.campaigns[rec.id] = { ...prev, ok: false, error, tried: new Date(now).toISOString(), ...extra }; };
    try {
      const c = await getCampaignNow(rec.id);
      if (!c.ok) { fail(`${NY_ERR(c)}.`); if (SLOW_DOWN.includes(c.code)) { out.stopped = 'rate_limit'; if (!dry) await writeAdoptState(state); break; } if (!dry) await writeAdoptState(state); continue; }
      if (acct && String(c.account_id || '') !== acct) { fail('This campaign is not in your ad account.'); continue; }
      const sets = await listCampaignAdSets(rec.id);
      if (!sets.ok) { fail(`${NY_ERR(sets)}.`); if (SLOW_DOWN.includes(sets.code)) { out.stopped = 'rate_limit'; if (!dry) await writeAdoptState(state); break; } continue; }
      const since = addDays(today, prev.backfilled ? -7 : -30), ins = await getInsights({ level: 'adset', since, until: today, campaignId: rec.id });
      if (!ins.ok) { fail(`${NY_ERR(ins)}.`); if (SLOW_DOWN.includes(ins.code)) { out.stopped = 'rate_limit'; if (!dry) await writeAdoptState(state); break; } continue; }
      const ids = new Set((sets.data || []).map(x => x.id)), rows = [];
      for (const r of ins.rows) { if (r.date && ids.has(r.adset_id)) rows.push({ ...r, campaign_id: rec.id, ad_id: '' }); else out.skippedRows++; }
      out.rows += rows.length;
      if (!dry) {
        await upsertResults(rows);
        state.campaigns[rec.id] = { ok: true, error: '', at: new Date(now).toISOString(), backfilled: true, partial: !!(ins.truncated || sets.truncated), rows: rows.length, objective: c.objective || '', status: c.status, effective_status: c.effective_status || c.status,
          budget: { daily: Number(c.daily_budget) || 0, lifetime: Number(c.lifetime_budget) || 0 }, sets: (sets.data || []).map(x => ({ id: x.id, name: x.name || 'An ad set', status: x.status, effective_status: x.effective_status || x.status, daily_budget: Number(x.daily_budget) || 0, lifetime_budget: Number(x.lifetime_budget) || 0 })), real3: prev.real3, real7: prev.real7 };
        await writeAdoptState(state);
      }
    } catch (e) { fail('The reading stopped on this campaign: ' + String(e.message || e).slice(0, 120)); }
  }
  // Real sales beside Meta's number, for the campaigns that have a tag (Kit and Circle are read once, only when some adopted campaign is tagged; the page shows this saved reading)
  if (!dry && !out.stopped && list.some(r => r.goal !== 'Lead' && r.tag) && Date.now() < deadline - 10000) {
    try {
      const sales = await readRealSales({ now, cache: new Map() }), ops = await listRows('campaigns').catch(() => []);
      const tags = tagCounts([...ops, ...list.map(r => ({ meta_campaign_id: r.id, utm: { utm_campaign: r.tag || '' } }))]);
      for (const rec of list.filter(r => r.goal !== 'Lead')) {
        const st = state.campaigns[rec.id]; if (!st?.ok) continue;
        const rows = (await listResults(rec.id, addDays(today, -7))).filter(r => !r.ad_id), pick = (from, to) => { const t = rows.filter(r => r.date >= from && r.date <= to).reduce((n, r) => ({ spend_cents: n.spend_cents + r.spend_cents, revenue_cents: n.revenue_cents + r.revenue_cents, purchases: n.purchases + r.purchases }), { spend_cents: 0, revenue_cents: 0, purchases: 0 }); const r = realFor({ sales, campaign: { utm: { utm_campaign: rec.tag || '' } }, tags, from, to, meta: t }); return { ...realSummary(r), factor: r.factor, spend_cents: r.spend_cents, roas: r.roas, from, to }; };
        st.real3 = pick(addDays(today, -3), addDays(today, -1)); st.real7 = pick(addDays(today, -7), addDays(today, -1)); st.real_at = new Date(now).toISOString();
      }
      await writeAdoptState(state);
    } catch (e) { out.errors.push({ error: 'The real sales could not be read for adopted campaigns just now.' }); }
  }
  // Real leads (the quiz) beside Meta's cost per lead, for adopted lead campaigns that have a tag (the quiz is read once, only then)
  if (!dry && !out.stopped && list.some(r => r.goal === 'Lead' && r.tag) && Date.now() < deadline - 10000) {
    try {
      const leads = await readRealLeads({ now, cache: new Map() }), ops = await listRows('campaigns').catch(() => []);
      const tags = tagCounts([...ops, ...list.map(r => ({ meta_campaign_id: r.id, utm: { utm_campaign: r.tag || '' } }))]);
      for (const rec of list.filter(r => r.goal === 'Lead')) {
        const st = state.campaigns[rec.id]; if (!st?.ok) continue;
        const rows = (await listResults(rec.id, addDays(today, -7))).filter(r => !r.ad_id), pick = (from, to) => { const t = rows.filter(r => r.date >= from && r.date <= to).reduce((n, r) => ({ spend_cents: n.spend_cents + r.spend_cents, leads: n.leads + r.leads }), { spend_cents: 0, leads: 0 }); const r = realLeadsFor({ leads, campaign: { utm: { utm_campaign: rec.tag || '' } }, tags, from, to, meta: t }); return { ...leadsSummary(r), factor: r.factor, cpl: r.cpl === Infinity ? null : r.cpl, from, to }; };
        st.leads3 = pick(addDays(today, -3), addDays(today, -1)); st.leads7 = pick(addDays(today, -7), addDays(today, -1)); st.leads_at = new Date(now).toISOString();
      }
      await writeAdoptState(state);
    } catch (e) { out.errors.push({ error: 'The quiz’s leads could not be read for adopted campaigns just now.' }); }
  }
  return out;
}

// "The last sync" is kept on the campaign; read it fresh so nothing else kept there (the draft's edits, the dry-run note) is lost
async function note(id, sync) {
  const c = await getRow('campaigns', id);
  if (c) await updateRow('campaigns', id, { meta_settings: { ...c.meta_settings, sync } });
}
