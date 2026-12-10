import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Campaigns from './Campaigns';
import '../social/social.css';
import './ads.css';

// Ads › Build (?view=campaigns): make something new by hand (Build.js), and every launch's Meta campaign, as a draft to review or paused in Meta. Directors and the Ads role.
export default async function CampaignsView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="Make a new campaign, ad set or ad by hand, or review the drafts a launch filled in. Nothing is sent to Meta until someone presses a button.">
      <Campaigns />
    </Shell>
  );
}
