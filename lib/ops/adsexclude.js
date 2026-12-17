// Members are never advertised to. Every ad set Ops builds (Send to Meta, and "add an ad set" on Ad Campaigns › Live in Meta) carries the members audience as an
// EXCLUSION, so people who already belong aren't charged for. The audience is chosen in Ad Campaigns › Rules & automation › Members (the Kit-to-Meta sync fills it later).
// Off, or with no audience chosen, nothing changes. An ad set that deliberately INCLUDES that audience is left alone.
import { readSettingValue, writeSetting } from './alerts.js';
import { listCampaignAdSetTargeting, setAdSetTargeting } from './meta-ads.js';

const KEY = 'member_exclusion', META_ID = /^[A-Za-z0-9_]{3,40}$/;
export async function readExclusion() {
  const r = (await readSettingValue(KEY, null)) || {};
  return { on: r.on === true, audience_id: String(r.audience_id || ''), by: r.by || '', at: r.at || '' };
}
// → an error in plain words, or ''
export async function saveExclusion(v, { who, log = async () => {} }) {
  const was = await readExclusion(), next = { on: v.on === true, audience_id: String(v.audience_id || '').trim() };
  if (next.audience_id && !META_ID.test(next.audience_id)) return 'The members audience is the number from Meta (letters and digits only).';
  if (next.on && !next.audience_id) return 'Choose the members audience first, then switch this on.';
  await writeSetting(KEY, { ...next, by: who, at: new Date().toISOString() }, who);
  if (was.on !== next.on) await log(who, 'Ads settings', 'Exclude members from new ad sets', 'on', was.on ? 'On' : 'Off', next.on ? 'On' : 'Off').catch(() => {});
  if (was.audience_id !== next.audience_id) await log(who, 'Ads settings', 'Members audience', 'audience_id', was.audience_id, next.audience_id).catch(() => {});
  return '';
}
// → the audience IDs to exclude (empty when it's off)
export async function exclusionIds() { const s = await readExclusion(); return s.on && s.audience_id ? [s.audience_id] : []; }

// Pure: the targeting with the exclusion added (never twice, never against an audience the ad set includes on purpose)
export function withExclusion(targeting, ids) {
  const t = { ...(targeting || {}) }, list = (ids || []).map(String).filter(Boolean);
  if (!list.length) return t;
  const included = new Set((t.custom_audiences || []).map(a => String(a.id)));
  const have = new Set((t.excluded_custom_audiences || []).map(a => String(a.id)));
  const add = list.filter(id => !included.has(id) && !have.has(id));
  if (add.length) t.excluded_custom_audiences = [...(t.excluded_custom_audiences || []), ...add.map(id => ({ id }))];
  return t;
}

// A campaign copied from a template (Wisdom School drafts) keeps the template's targeting, so the members audience is added to each of its ad sets here (the same write gate).
// → { ok, changed } (nothing to do when it's off, or the copy was a dry run)
export async function excludeInCampaign(campaignId, ids) {
  if (!ids?.length || !campaignId || String(campaignId).startsWith('dryrun-')) return { ok: true, changed: 0 };
  const sets = await listCampaignAdSetTargeting(campaignId);
  if (!sets.ok) return { ok: false, error: sets.error };
  let changed = 0;
  for (const a of sets.data || []) {
    const t = withExclusion(a.targeting, ids);
    if (JSON.stringify(t) === JSON.stringify(a.targeting || {})) continue;
    const r = await setAdSetTargeting(a.id, t);
    if (!r.ok) return { ok: false, error: r.error, changed };
    changed++;
  }
  return { ok: true, changed };
}
