// Ad Campaigns › Live in Meta, "Add an ad set": a new group of people for a campaign made outside Ops (Ads Manager or Make's Ad Agent). The person picks who (an audience from the library, Meta interests
// they search for, or a saved audience such as past buyers), where and what ages, a daily budget, and which of the campaign's ad sets to copy the ads from. The new ad set is set up
// like that one (the same goal, conversion event, bidding and placements) and carries copies of its ads (the same creatives: no new pictures or words are made here).
//
// Every write goes through the one write gate in meta-ads.js: without META_ADS_LIVE=live the press is only RECORDED and Meta is not changed. Meta is read again first; nothing is made
// if the campaign isn't as the page showed it. Made in this order: the ad set (PAUSED), its ads (PAUSED, then switched on, so they run whenever the ad set does), then, if asked, the
// ad set switched on. If Meta refuses part-way, what was made stays paused and the person is told exactly what is there. A budget is never above Ops' $60 a day ceiling for one ad set.
// History: one row in ads_actions (kind meta_adset_new, keyed by the campaign's Meta id, adset_id the new ad set). When it was started, Reverse pauses it again (reverseAdSet).
import { hasToken, isLive, GOALS, getAdSetFull, listAdSetAds, listCampaignAdSets, listCustomAudiences, searchInterests, createAdSetLike, createAd, setStatus } from './meta-ads.js';
import { lookNow } from './adsmanual.js';
import { listRows, getRow, createRow, adsTablesExist } from './adsstore.js';
import { rankLibrary, topicWords, hasAudience } from './adsaudiences.js';
import { parseDollars, dollars, SET_CEILING_CENTS, MIN_DAILY_CENTS } from './adsaccountmath.js';
import { noteChange } from './adsaccount.js';
import { exclusionIds, withExclusion } from './adsexclude.js';

const fail = (status, error) => ({ ok: false, status, error });
const HOLD = 'Nothing was made.';
const ID = /^[A-Za-z0-9_]{3,40}$/, ROW = /^[A-Za-z0-9_-]{3,64}$/, INTEREST = /^\d{5,20}$/;   // a Meta id; a row id in the Ads database; a Meta interest id
export const COUNTRIES = { US: 'United States', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia', NZ: 'New Zealand', IE: 'Ireland' };
export const DEFAULT_PLACE = { countries: ['US', 'GB', 'CA', 'AU'], age_min: 25, age_max: 65 };
export const MAX_ADS = 6, MAX_INTERESTS = 10;
const GONE = ['ARCHIVED', 'DELETED'];
const PLACEMENT_KEYS = ['publisher_platforms', 'facebook_positions', 'instagram_positions', 'audience_network_positions', 'messenger_positions', 'device_platforms'];
const ended = (c, now = Date.now()) => !!c.stop_time && Date.parse(c.stop_time) < now;   // its end date has passed: a new ad set would never run
// An ad set with no ads yet (a new campaign's first, or one whose ads come next from Build › New ad): set up from the campaign's goal, Ops' pixel and Meta's automatic placements
export function blankLike(objective, pixelId) {
  const g = Object.values(GOALS).find(x => x.objective === objective);
  if (!g) return null;
  return { optimization_goal: g.optimization, billing_event: 'IMPRESSIONS', bid_strategy: 'LOWEST_COST_WITHOUT_CAP', ...(g.event && pixelId ? { promoted_object: { pixel_id: pixelId, custom_event_type: g.event } } : {}), needs_pixel: !!g.event };
}
const plain = s => String(s || '').replace(/\s+/g, ' ').trim();

// ---- Who: the three kinds of audience, turned into Meta's targeting (pure, so the tests check it by hand)
// audience: { kind: 'library', id } | { kind: 'interests', items: [{ id, name }] } | { kind: 'saved', id }.  lib: the library row (for 'library'); saved: Meta's saved audiences (for 'saved').
export function whoOf(audience, { lib, saved } = {}) {
  const a = audience || {};
  if (a.kind === 'library') {
    if (!lib) return { error: 'That audience isn’t in the library any more. Pick another.' };
    if (lib.standing === 'Retired') return { error: `“${lib.name}” is retired in the library (it didn’t work). Bring it back there first, or pick another.` };
    const t = lib.meta_settings?.targeting || lib.meta_settings || {};
    if (!hasAudience(t)) return { error: `“${lib.name}” has no Meta settings saved, so Ops can’t tell Meta who it is. Pick another.` };
    const keep = {}; for (const k of ['flexible_spec', 'custom_audiences', 'excluded_custom_audiences', 'exclusions']) if (t[k]) keep[k] = t[k];
    return { targeting: keep, name: lib.name, kind: 'library', audience_id: lib.id };
  }
  if (a.kind === 'interests') {
    const items = (Array.isArray(a.items) ? a.items : []).map(i => ({ id: String(i?.id || ''), name: plain(i?.name).slice(0, 100) }));
    if (!items.length) return { error: 'Pick at least one interest.' };
    if (items.length > MAX_INTERESTS) return { error: `Pick at most ${MAX_INTERESTS} interests for one ad set.` };
    if (items.some(i => !INTEREST.test(i.id) || !i.name)) return { error: 'One of those interests doesn’t look right. Search again and pick from the list.' };
    const uniq = [...new Map(items.map(i => [i.id, i])).values()];
    return { targeting: { flexible_spec: [{ interests: uniq }] }, name: `Interests · ${uniq.map(i => i.name).join(', ')}`, kind: 'interests', interests: uniq };
  }
  if (a.kind === 'saved') {
    const s = (saved || []).find(x => String(x.id) === String(a.id || ''));
    if (!s) return { error: 'That saved audience isn’t in your Meta account any more. Pick another.' };
    return { targeting: { custom_audiences: [{ id: String(s.id) }] }, name: s.name || 'A saved audience', kind: 'saved' };
  }
  return { error: 'Pick who the ad set is for.' };
}
// Where and what ages (pure). Countries from the short list; ages 18 to 65.
export function placeOf({ countries, age_min, age_max } = {}) {
  const cs = [...new Set((Array.isArray(countries) ? countries : []).map(String))];
  if (!cs.length) return { error: 'Pick at least one country.' };
  if (cs.some(c => !COUNTRIES[c])) return { error: 'One of those countries isn’t on the list.' };
  const lo = Number(age_min), hi = Number(age_max);
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 18 || hi > 65 || lo > hi) return { error: 'Ages go from 18 to 65, youngest first.' };
  return { geo_locations: { countries: cs }, age_min: lo, age_max: hi };
}
// The whole targeting: who + where + the source ad set's placements (so its pictures and videos still fit where they show)
export function targetingOf(who, place, sourceTargeting = {}) {
  const t = { ...who.targeting, ...place };
  for (const k of PLACEMENT_KEYS) if (sourceTargeting[k]) t[k] = sourceTargeting[k];
  return t;
}
// The budget (pure): none of its own when the campaign holds it; otherwise dollars between the minimum and the ceiling
export function budgetOf(campaignHoldsIt, typed) {
  if (campaignHoldsIt) return { cents: 0 };
  const cents = parseDollars(typed);
  if (cents == null) return { error: 'Enter the daily budget in dollars, like 20 or 20.50.' };
  if (cents < MIN_DAILY_CENTS) return { error: `The smallest daily budget is ${dollars(MIN_DAILY_CENTS)}.` };
  if (cents > SET_CEILING_CENTS) return { error: `${dollars(cents)} a day is above the ${dollars(SET_CEILING_CENTS)} a day ceiling Ops keeps for one ad set. Start lower; the morning rules raise winners.` };
  return { cents };
}
// A starting budget: the middle of the running ad sets' budgets, inside the limits; $20 when there is nothing to go by
export function startingBudget(sets) {
  const b = sets.filter(s => s.status === 'ACTIVE' && Number(s.daily_budget) > 0).map(s => Number(s.daily_budget)).sort((x, y) => x - y);
  const mid = b.length ? b[Math.floor((b.length - 1) / 2)] : 2000;
  return Math.max(MIN_DAILY_CENTS, Math.min(SET_CEILING_CENTS, mid));
}
const today = (now = new Date()) => now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'America/New_York' });
export const defaultName = (whoName, now) => `${plain(whoName).slice(0, 80)} · added ${today(now)}`;

async function library(words) {
  if (!(await adsTablesExist().catch(() => false))) return [];
  const rows = await listRows('audiences').catch(() => []);
  return rankLibrary(rows, words).filter(a => hasAudience(a.meta_settings?.targeting || a.meta_settings)).slice(0, 12)
    .map(a => ({ id: a.id, name: a.name, detail: a.description || '', standing: a.standing, best: a.best_result?.roas ? `best return ${Number(a.best_result.roas).toFixed(1)}×` : a.best_result?.cpl_cents ? `best cost per lead ${dollars(a.best_result.cpl_cents)}` : '' }));
}

// ---- What the form needs for one campaign: its ad sets to copy from (with how many ads each has), audiences, a starting budget and place
export async function newAdSetOptions(campaignId) {
  const now = await lookNow(campaignId); if (!now.ok) return now;
  if (GONE.includes(now.status)) return fail(409, `“${now.name}” is ${now.status.toLowerCase()} in Meta, so nothing can be added to it.`);
  if (ended(now.c)) return fail(409, `“${now.name}” has ended (its end date has passed), so a new ad set would never run.`);
  const setsR = await listCampaignAdSets(campaignId);
  if (!setsR.ok) return fail(502, `Ops couldn’t read the campaign’s ad sets (${setsR.error}).`);
  const sets = (setsR.data || []).filter(s => !GONE.includes(s.status)).slice(0, 12);
  const sources = [];
  for (const s of sets) {
    const ads = await listAdSetAds(s.id);
    const n = ads.ok ? (ads.data || []).filter(a => a.creative?.id && !GONE.includes(a.status)).length : 0;
    sources.push({ id: s.id, name: s.name || 'An ad set', status: s.status, ads: n });
  }
  const best = sources.find(s => s.status === 'ACTIVE' && s.ads) || sources.find(s => s.ads);
  let place = DEFAULT_PLACE;
  if (best) { const full = await getAdSetFull(best.id); const t = full.ok ? full.targeting || {} : {}; const cs = (t.geo_locations?.countries || []).filter(c => COUNTRIES[c]); if (cs.length) place = { countries: cs, age_min: Math.max(18, t.age_min || 25), age_max: Math.min(65, t.age_max || 65) }; }
  const savedR = await listCustomAudiences();
  const holds = now.plan.mode === 'campaign' || Number(now.c.lifetime_budget) > 0;
  return { ok: true, campaign: { id: campaignId, name: now.name, status: now.status, objective: now.c.objective },
    sources, source: best?.id || '', library: await library(topicWords(now.name)),
    saved: savedR.ok ? (savedR.data || []).map(a => ({ id: a.id, name: a.name, kind: a.subtype || '', size: Number(a.approximate_count_lower_bound) || 0 })).slice(0, 40) : [],
    blank: !!blankLike(now.c.objective, process.env.META_PIXEL_ID) && (!blankLike(now.c.objective, '').needs_pixel || !!process.env.META_PIXEL_ID),
    budget: { on_campaign: holds, start_cents: holds ? 0 : startingBudget(setsR.data || []), ceiling_cents: SET_CEILING_CENTS, min_cents: MIN_DAILY_CENTS },
    place, countries: COUNTRIES, live: isLive(), max_interests: MAX_INTERESTS,
    seen: { status: now.status, adsets: (setsR.data || []).map(s => s.id).sort() } };
}

// ---- Meta's interests for a word (a read)
export async function findInterests(q) {
  const w = plain(q);
  if (w.length < 2 || w.length > 60) return fail(400, 'Type at least two letters.');
  if (!hasToken()) return fail(503, 'Meta isn’t connected yet.');
  const r = await searchInterests(w, 15);
  if (!r.ok) return fail(502, `Meta didn’t answer (${r.error}).`);
  return { ok: true, interests: (r.data || []).filter(i => INTEREST.test(String(i.id))).map(i => ({ id: String(i.id), name: i.name, size: Number(i.audience_size_lower_bound) || 0 })) };
}

// ---- The press. body: { campaign, source, audience, countries, age_min, age_max, dollars, name, start, seen }; who = the person's name.
export async function addAdSet(b, who, nowDate = new Date()) {
  const campaignId = String(b?.campaign || '');
  const now = await lookNow(campaignId); if (!now.ok) return now;
  const cname = `“${now.name}”`;
  if (GONE.includes(now.status)) return fail(409, `${cname} is ${now.status.toLowerCase()} in Meta, so nothing can be added to it. ${HOLD}`);
  if (ended(now.c, nowDate.getTime())) return fail(409, `${cname} has ended (its end date has passed), so a new ad set would never run. ${HOLD}`);
  const seen = b.seen && typeof b.seen === 'object' ? b.seen : null;
  const setsR = await listCampaignAdSets(campaignId);
  if (!setsR.ok) return fail(502, `Ops couldn’t check Meta first (${setsR.error}). ${HOLD}`);
  const ids = (setsR.data || []).map(s => s.id).sort();
  if (!seen || seen.status !== now.status || JSON.stringify((seen.adsets || []).map(String).sort()) !== JSON.stringify(ids)) return fail(409, `${cname} has been changed in Meta since you opened this (its status or its ad sets). Close the form and open it again. ${HOLD}`);

  // Copy from: one of this campaign's own ad sets, with at least one ad. Or 'none': no ads yet, set up from the campaign's goal (its ads come from Build › New ad)
  const sid = String(b.source || '');
  let src, ads;
  if (sid === 'none') {
    const like = blankLike(now.c.objective, process.env.META_PIXEL_ID);
    if (!like) return fail(409, `${cname} isn’t a sales, leads or visits campaign, so Ops can’t set up an ad set for it from scratch. Copy one of its ad sets instead. ${HOLD}`);
    if (like.needs_pixel && !like.promoted_object) return fail(503, `The pixel (META_PIXEL_ID) isn’t set in Vercel, so Meta wouldn’t know what a sale or a lead is. ${HOLD}`);
    src = { name: '', targeting: {}, ...like }; delete src.needs_pixel; ads = [];
  } else {
    if (!ID.test(sid) || !ids.includes(sid)) return fail(400, 'Pick one of this campaign’s ad sets to copy the ads from.');
    src = await getAdSetFull(sid);
    if (!src.ok) return fail(502, `Ops couldn’t read that ad set (${src.error}). ${HOLD}`);
    const adsR = await listAdSetAds(sid);
    if (!adsR.ok) return fail(502, `Ops couldn’t read that ad set’s ads (${adsR.error}). ${HOLD}`);
    ads = (adsR.data || []).filter(a => a.creative?.id && !GONE.includes(a.status)).slice(0, MAX_ADS);
    if (!ads.length) return fail(409, `“${src.name}” has no ads to copy. Pick another ad set. ${HOLD}`);
  }

  // Who, where, how much, what it is called
  let lib = null, saved = [];
  if (b.audience?.kind === 'library') lib = ROW.test(String(b.audience.id || '')) ? await getRow('audiences', String(b.audience.id)).catch(() => null) : null;
  if (b.audience?.kind === 'saved') { const r = await listCustomAudiences(); if (!r.ok) return fail(502, `Ops couldn’t read your saved audiences (${r.error}). ${HOLD}`); saved = r.data || []; }
  const whoIs = whoOf(b.audience, { lib, saved }); if (whoIs.error) return fail(400, whoIs.error);
  const place = placeOf(b); if (place.error) return fail(400, place.error);
  const holds = now.plan.mode === 'campaign' || Number(now.c.lifetime_budget) > 0;
  const money = budgetOf(holds, b.dollars); if (money.error) return fail(400, money.error);
  const name = plain(b.name).slice(0, 120) || defaultName(whoIs.name, nowDate);
  if ((setsR.data || []).some(s => !GONE.includes(s.status) && plain(s.name).toLowerCase() === name.toLowerCase())) return fail(409, `${cname} already has an ad set called “${name}”. Give this one another name. ${HOLD}`);
  const targeting = withExclusion(targetingOf(whoIs, place, src.targeting || {}), await exclusionIds().catch(() => []));   // members are excluded from every ad set (adsexclude.js)
  const start = b.start === true && ads.length > 0;   // an ad set with no ads stays paused until its ads are added
  const where = place.geo_locations.countries.map(c => COUNTRIES[c]).join(', ');
  const spend = holds ? 'sharing the campaign’s budget' : `${dollars(money.cents)} a day`;
  const sentence = `a new ad set “${name}” in ${cname} for ${whoIs.name}, ages ${place.age_min}–${place.age_max} in ${where}, ${spend}, ${ads.length ? `with ${ads.length} ad${ads.length === 1 ? '' : 's'} copied from “${src.name}”` : 'with no ads yet'}, ${start ? 'to start at once' : 'to stay paused'}`;
  const after = { level: 'adset', created: true, status: start ? 'ACTIVE' : 'PAUSED', name, who: whoIs.name, audience: { kind: whoIs.kind, ...(whoIs.audience_id ? { id: whoIs.audience_id } : {}) }, place: { countries: place.geo_locations.countries, age_min: place.age_min, age_max: place.age_max }, daily_cents: money.cents, ads: ads.length, from: sid === 'none' ? '' : sid };

  // The writes, in order, through the gate
  const made = await createAdSetLike({ campaignId, name, like: src, targeting, dailyBudgetCents: money.cents });
  if (!made.ok) {
    await createRow('actions', { campaign_id: campaignId, kind: 'meta_adset_new', by: who, dry_run: true, detail: `Tried to add ${sentence}, but Meta said no (${made.error}). ${HOLD}`, before: {}, after: { ...after, failed: true } }).catch(() => {});
    return fail(502, `Meta said no (${made.error}). ${HOLD}`);
  }
  if (made.dryRun) {
    try { await createRow('actions', { campaign_id: campaignId, kind: 'meta_adset_new', by: who, dry_run: true, detail: `Recorded only (live changes are off): ${sentence}.`, before: {}, after }); }
    catch { return fail(502, `Ops couldn’t write this down, so it did nothing. Try again in a moment. ${HOLD}`); }
    return { ok: true, dryRun: true, message: `Recorded only: nothing was made in Meta because live changes are off. With live changes on, there would be ${sentence}.` };
  }
  const adsetId = made.id, adIds = [];
  let problem = '';
  for (const [i, a] of ads.entries()) {
    const r = await createAd({ adsetId, creativeId: a.creative.id, name: `${plain(a.name).slice(0, 90) || `Ad ${i + 1}`} · copy` });
    if (!r.ok) { problem = `making ad ${i + 1} of ${ads.length}: ${r.error}`; break; }
    adIds.push(r.id);
    const on = await setStatus(r.id, 'ACTIVE');
    if (!on.ok) { problem = `switching on ad ${i + 1}: ${on.error}`; break; }
  }
  if (!problem && start) { const on = await setStatus(adsetId, 'ACTIVE'); if (!on.ok) problem = `starting the ad set: ${on.error}`; }
  if (problem) {
    const text = `The new ad set “${name}” was made in ${cname} but is paused, with ${adIds.length} of ${ads.length} ads, because Meta said no while ${problem}. Finish it in Ads Manager or leave it paused.`;
    await createRow('actions', { campaign_id: campaignId, adset_id: adsetId, kind: 'meta_adset_new', by: who, dry_run: false, detail: text, before: {}, after: { ...after, status: 'PAUSED', failed: true, ads_made: adIds.length } }).catch(() => {});
    await noteChange(campaignId, { added: { id: adsetId, name, campaign_id: campaignId, status: 'PAUSED', daily_cents: money.cents } }).catch(() => {});
    return fail(502, text);
  }
  let saved1 = null;
  try { saved1 = await createRow('actions', { campaign_id: campaignId, adset_id: adsetId, kind: 'meta_adset_new', by: who, dry_run: false, detail: `${sentence[0].toUpperCase()}${sentence.slice(1)}.`, before: {}, after: { ...after, ad_ids: adIds }, ...(start ? { reverse_to: { level: 'adset', status: 'PAUSED' } } : {}) }); }
  catch (e) { console.error('Ads: could not record a new ad set', String(e.message || e).slice(0, 120)); }
  await noteChange(campaignId, { added: { id: adsetId, name, campaign_id: campaignId, status: start ? 'ACTIVE' : 'PAUSED', daily_cents: money.cents } }).catch(() => {});
  if (whoIs.kind === 'interests') await keepInLibrary(whoIs).catch(() => {});
  const done = ads.length ? `Added: “${name}” in ${cname}, ${spend}, with ${ads.length} ad${ads.length === 1 ? '' : 's'}. ${start ? 'It is running; Meta reviews new ads first, which can take a few hours.' : 'It is paused: press Resume on it when you are ready.'}`
    : `Added: “${name}” in ${cname}, ${spend}, with no ads yet. It stays paused: add its ads with Build › New ad, then press Resume on it.`;
  return { ok: true, dryRun: false, adset_id: adsetId, action_id: saved1?.id || null, message: saved1 ? done : `${done} (It could not be written to the list of changes. Tell Jacob.)` };
}
// New interests go into the audience library as "Not tested", so the next ad set can pick them from there
async function keepInLibrary(whoIs) {
  if (!(await adsTablesExist())) return;
  const rows = await listRows('audiences');
  if (rows.some(a => a.name.toLowerCase() === whoIs.name.toLowerCase())) return;
  await createRow('audiences', { name: whoIs.name.slice(0, 200), description: 'Added from Ad Campaigns › Live in Meta.', source: 'interest', meta_settings: { targeting: { flexible_spec: [{ interests: whoIs.interests }] } }, standing: 'Not tested' });
}
