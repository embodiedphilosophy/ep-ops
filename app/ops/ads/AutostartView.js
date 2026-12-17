import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import AutostartSettings from './AutostartSettings';
import '../social/social.css';
import './ads.css';

// Ad Campaigns › Rules & automation › Auto-start: the one switch for starting planned campaigns on their day (lib/ops/adsautostart.js). Directors change it; the Ads role reads.
export default async function AutostartView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors change, the Ads role reads" title="Ads"
      desc="Whether campaigns on the Calendar start by themselves on their first day.">
      <AutostartSettings />
    </Shell>
  );
}
