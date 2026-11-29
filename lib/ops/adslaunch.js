// The Launch button (Ads › Suggestions review page): the two buttons of the draft, in order, behind ONE question. It never skips a step and never does anything the two buttons would refuse:
//   1. Send to Meta, paused (adssend.sendPaused)   2. Start (adssend.startCampaign)
// A person presses it: nothing automatic ever calls launchDraft (lib/ops/adsautorun.js only builds unsent drafts).
// Both go through the one write gate in meta-ads.js: unless META_ADS_LIVE is "live" nothing reaches Meta and the answer says so. If Meta says no at any step the draft is left as it was (or, if only
// the second step failed, as "sent to Meta, paused": nothing spending) and the answer says exactly where it stopped, so nothing is ever half-launched without telling.
import { campaignTree, createRow, updateRow } from './adsstore';
import { sendPaused, startCampaign } from './adssend';
import { runChecks } from './adscheck';
import { isLive } from './meta-ads';
import { saveState } from './adsqueue';

export const RECORDED_ONLY = 'Recorded only: Meta wasn’t changed because live changes are off.';
export async function launchDraft(id, who) {
  const t = await campaignTree(id); if (!t) return { ok: false, error: 'No such campaign' };
  const c = t.campaign;
  if (!['draft', 'sent_paused'].includes(c.status)) return { ok: false, error: 'This campaign has already started.' };
  const checks = await runChecks(t);
  if (!checks.canStart) return { ok: false, step: 'check', error: `Not ready to launch yet: ${checks.failing.join('; ')}.`, failing: checks.failing };
  const live = isLive(), log = detail => createRow('actions', { campaign_id: id, kind: 'launch', by: who, dry_run: !live, detail }).catch(() => {});
  if (c.status === 'draft') {
    const s = await sendPaused(id, who);
    if (!s.ok) return { ok: false, step: 'send', error: `Meta didn’t take it, so nothing was started and the draft is as it was. ${s.error}`, left: 'draft' };
  }
  const g = await startCampaign(id, who);
  if (!g.ok) return { ok: false, step: 'start', error: `The campaign was made in Meta but did not finish starting. ${g.error} It is kept here as “sent to Meta, paused”; press Launch again to try the start again.`, left: live ? 'sent_paused' : 'draft' };
  await log(live ? 'Launch pressed: sent to Meta paused, then started' : 'Launch pressed with live changes off: recorded only, nothing sent to Meta');
  if (!live) return { ok: true, dryRun: true, message: RECORDED_ONLY, would: g.would };
  const sid = c.meta_settings?.suggestion?.id;
  if (sid) await saveState(sid, { state: 'launched', draft_id: id, launched_at: new Date().toISOString(), launched_by: who }, who).catch(() => {});
  await updateRow('campaigns', id, { meta_settings: { ...(await campaignTree(id)).campaign.meta_settings, launched: { at: new Date().toISOString(), by: who } } });
  const started = g.experiment;   // a planned experiment starts when a person starts its campaign for real (adssend.startCampaign); who pressed Launch is who approved it
  return { ok: true, dryRun: false, message: `Launched. The campaign is live. Its automatic rules stay off until you switch them on.${started ? ' Its experiment has started; Ops reads it when its read date comes.' : ''}`, would: g.would, experiment: started || '' };
}
