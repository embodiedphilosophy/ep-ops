// Tagging the links in emails Ops builds, so Launch results can follow a purchase back to one email. OFF unless Settings › "Tag email links so launch results can follow them" is on.
// Only links to EP's own sites are tagged (never a Zoom or other outside link), only emails that belong to a launch, and a link that already carries a utm_ tag keeps it untouched (never tagged twice).
import { launchRows } from './launches';
import { settingOn, EMAIL_TAGS } from './opssettings';
import { emailUtm } from './utmtag.js';

// The tags for one planned email, or null (setting off, not part of a launch, launch not found). Never throws.
export async function emailTagFor(plan) {
  try {
    if (!plan?.launch_id || !(await settingOn(EMAIL_TAGS))) return null;
    const l = (await launchRows()).find(x => x.id === plan.launch_id);
    return l && plan.id ? emailUtm(l, plan.id) : null;
  } catch { return null; }
}
