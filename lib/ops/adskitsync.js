// Kit → Meta customer-list audiences, kept up to date every day. One audience for each row on the "Ads Audiences" tab (Ad Campaigns › Rules & automation › Kit audiences): a Kit tag, a Kit segment
// or the whole list. Everyone who belongs to it is sent to Meta as hashed email addresses (SHA-256, hashed in meta-ads.js), and the audience is REPLACED each day so people who left Kit leave
// the audience too. The row with role "members" is the exclusion audience: its Meta ID is also offered to Ad Campaigns › Rules & automation › Members (lib/ops/adsexclude.js) when that has none yet.
//
// SAFETY, in order:
//   1. Reading Kit changes nothing. Nothing is sent to Meta until a DIRECTOR has pressed "Approve the first real sync" (after looking at the dry run, which shows how many people each audience would have).
//   2. Even then Meta only changes when META_ADS_LIVE=live (the one write gate in meta-ads.js); otherwise it is a dry run that sends nothing.
//   3. An audience that would shrink by more than half in one day is HELD, not replaced (a failed Kit read must never empty an audience that ads are using).
//   4. PRIVACY: only counts are ever stored, returned or logged. No address, no name and no hash leaves this file except inside the upload to Meta.
//   5. The daily run does a bounded amount of work: an audience already synced today is skipped, so a long list finishes over the next run.
import { readSettingValue, writeSetting } from './alerts.js';
import { readPlain, updatePlain } from './store';
import { listTags, tagSubscribers, listSegments, segmentSubscribers, allSubscribers, kitConfigured } from '../kit.js';
import { createCustomAudience, replaceAudienceUsers, hasToken, isLive } from './meta-ads.js';
import { readExclusion, saveExclusion } from './adsexclude.js';
import { nyDate } from './adssync.js';

const KEY = 'kit_audience_sync', TAB = 'Ads Audiences', SOURCES = ['tag', 'segment', 'list'], MIN_FOR_META = 100, RUN_MS = 95000;
const clean = e => String(e || '').replace(/[^\s@()]+@[^\s@()]+/g, '(address)').slice(0, 160);   // an error never carries an address
const norm = s => String(s || '').trim().toLowerCase();

export async function readSync() {
  const r = (await readSettingValue(KEY, null)) || {};
  return { on: r.on === true, approved_by: r.approved_by || '', approved_at: r.approved_at || '', by: r.by || '', at: r.at || '' };
}
// action: 'on' | 'off' | 'approve' (directors only: the caller checks) | 'unapprove'
export async function setSync(action, { who, log = async () => {} }) {
  const was = await readSync(), next = { on: was.on, approved_by: was.approved_by, approved_at: was.approved_at };
  if (action === 'on') next.on = true; else if (action === 'off') next.on = false;
  else if (action === 'approve') { next.approved_by = who; next.approved_at = new Date().toISOString(); }
  else if (action === 'unapprove') { next.approved_by = ''; next.approved_at = ''; }
  else return 'Say on, off or approve.';
  await writeSetting(KEY, { ...next, by: who, at: new Date().toISOString() }, who);
  if (was.on !== next.on) await log(who, 'Ads settings', 'Daily Kit audience sync', 'on', was.on ? 'On' : 'Off', next.on ? 'On' : 'Off').catch(() => {});
  if (!!was.approved_at !== !!next.approved_at) await log(who, 'Ads settings', 'First real Kit audience sync', 'approved', was.approved_at ? 'Approved' : 'Not approved', next.approved_at ? 'Approved' : 'Not approved').catch(() => {});
  return '';
}

// Who is in a row's Kit group. kit: { tags, tagSubscribers, segments, segmentSubscribers, allSubscribers } (the real ones by default; tests pass fakes).
// → { ok, emails } | { ok: false, why } (plain words)
export async function whoIsIn(row, kit) {
  const source = norm(row.source), name = String(row.kit_name || '').trim();
  try {
    if (source === 'list') return { ok: true, emails: (await kit.allSubscribers()).map(s => s.email_address) };
    if (!SOURCES.includes(source)) return { ok: false, why: 'Source must be tag, segment or list.' };
    if (!name) return { ok: false, why: `Add the ${source}’s name from Kit in “Kit name”.` };
    const found = source === 'tag' ? (await kit.tags()).find(t => norm(t.name) === norm(name)) : (await kit.segments()).find(t => norm(t.name) === norm(name));
    if (!found) return { ok: false, why: `Kit has no ${source} called “${name}”.` };
    return { ok: true, emails: (await (source === 'tag' ? kit.tagSubscribers(found.id) : kit.segmentSubscribers(found.id))).map(s => s.email_address) };
  } catch (e) { return { ok: false, why: `Kit couldn’t be read just now (${clean(e.message)}).` }; }
}
const validEmails = list => [...new Set(list.map(norm).filter(e => /^[^@\s]+@[^@\s]+$/.test(e)))];

const realKit = () => ({ tags: listTags, tagSubscribers, segments: listSegments, segmentSubscribers, allSubscribers });
const realMeta = () => ({ create: createCustomAudience, replace: replaceAudienceUsers });

// The run. preview: read Kit and say what would be sent; change nothing anywhere. Returns counts only.
// → { on, approved, live, today, results: [{ row, audience, action, count, before, why }] }   action: would-send | sent | dry-run | held | skipped | error
export async function runKitSync({ now = new Date(), preview = false, force = false, kit = realKit(), meta = realMeta(), deadline = Date.now() + RUN_MS } = {}) {
  const s = await readSync(), today = nyDate(now), approved = !!s.approved_at, live = isLive();
  const out = { on: s.on, approved, live, today, results: [] };
  if (!preview && !s.on) return out;
  if (!kitConfigured() && kit.tags === listTags) return { ...out, error: 'Kit isn’t connected (KIT_API_KEY).' };
  let rows; try { rows = (await readPlain(TAB)).rows; } catch { return { ...out, error: 'The Ads Audiences tab isn’t in the sheet yet. Open Ad Campaigns › Rules & automation › Kit audiences and press Create it.' }; }
  for (const r of rows) {
    const v = r.values, audience = String(v.audience || '').trim(); if (!audience) continue;
    const item = { row: r.row, audience, role: String(v.role || 'audience').trim() };
    if (!preview && !force && String(v.last_synced || '').slice(0, 10) === today) { out.results.push({ ...item, action: 'skipped', why: 'Already synced today.' }); continue; }
    if (Date.now() > deadline) { out.results.push({ ...item, action: 'skipped', why: 'Out of time for today; it goes next run.' }); continue; }
    const who = await whoIsIn(v, kit);
    if (!who.ok) { out.results.push({ ...item, action: 'error', why: who.why }); continue; }
    const emails = validEmails(who.emails), before = Number(String(v.last_count || '').replace(/,/g, '')) || 0;
    item.count = emails.length; item.before = before;
    if (!emails.length) { out.results.push({ ...item, action: 'held', why: 'Nobody is in it in Kit, so it was left as it is.' }); continue; }
    if (before >= 20 && emails.length < before / 2) { out.results.push({ ...item, action: 'held', why: `It would shrink from ${before} to ${emails.length} people in one day, so it was left as it is. Check Kit, then press “Sync now”.` }); continue; }
    if (preview || !approved) { out.results.push({ ...item, action: 'would-send', why: emails.length < MIN_FOR_META ? `Meta needs about ${MIN_FOR_META} people before an audience can be used; this one has ${emails.length}.` : '' }); continue; }
    if (!hasToken()) { out.results.push({ ...item, action: 'error', why: 'Meta isn’t connected yet.' }); continue; }
    let id = String(v.meta_audience_id || '').trim();
    if (!id) {
      const c = await meta.create({ name: `EP · ${audience}`, description: 'Kept up to date daily by Ops from Kit (hashed emails).' });
      if (!c.ok) { out.results.push({ ...item, action: 'error', why: `Meta wouldn’t make the audience (${clean(c.error)}).` }); continue; }
      id = c.dryRun ? '' : c.id;
      item.created = !!id;
    }
    const up = await meta.replace(id || 'dryrun-audience', emails);
    if (!up.ok) { out.results.push({ ...item, action: 'error', why: `Meta wouldn’t take the list (${clean(up.error)}).` }); continue; }
    if (up.dryRun) { out.results.push({ ...item, action: 'dry-run', why: 'Live changes are off, so nothing was sent to Meta.' }); continue; }
    try { await updatePlain(TAB, r.row, { meta_audience_id: id, last_synced: today, last_count: String(emails.length), note: emails.length < MIN_FOR_META ? `Only ${emails.length} people so far; Meta needs about ${MIN_FOR_META} before it can be used.` : '' }, { who: 'Kit audience sync' }); }
    catch (e) { item.why = `Sent, but the sheet row couldn’t be updated (${clean(e.message)}).`; }
    if (norm(v.role) === 'members' && id) await offerMembers(id).catch(() => {});
    out.results.push({ ...item, action: 'sent' });
  }
  return out;
}
// The members audience is offered to the member-exclusion setting when that has no audience yet (its switch is left exactly as it is)
async function offerMembers(id) { const cur = await readExclusion(); if (!cur.audience_id) await saveExclusion({ on: cur.on, audience_id: id }, { who: 'Kit audience sync' }); }

// What Ad Campaigns › Rules & automation › Kit audiences shows: the rows with their last counts (no emails exist here to show)
export async function syncView() {
  const s = await readSync();
  let rows = null; try { rows = (await readPlain(TAB, { light: true })).rows.map(r => ({ row: r.row, audience: r.values.audience, source: r.values.source, kit_name: r.values.kit_name, role: r.values.role, linked: !!String(r.values.meta_audience_id || '').trim(), last_synced: r.values.last_synced, last_count: r.values.last_count, note: r.values.note })); } catch { /* the tab isn't there yet */ }
  return { ...s, live: isLive(), kit: kitConfigured(), meta: hasToken(), rows };
}
