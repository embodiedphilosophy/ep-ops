import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import AdsThresholds from '../settings/AdsThresholds';
import './ads.css';

// Ad Campaigns › Rules & automation › Audience library rules (Dec 2026, once Settings › Connections and jobs): the five numbers that decide an audience's standing
// in the Audience library. Directors change them; the Ads role sees what they are on the Audience library itself.
export default async function LibraryRulesView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · Settings" title="Audience library rules"
      desc="How much spend, over how many days, and how many good or poor campaigns make an audience Proven, Promising or Retired.">
      {user.director ? <AdsThresholds /> : <p className="ops-empty">Directors set these. The current numbers are written under Ad Campaigns › What works › Audience library.</p>}
    </Shell>
  );
}
