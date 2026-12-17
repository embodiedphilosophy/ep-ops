import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import MembersSettings from './MembersSettings';
import '../social/social.css';
import './ads.css';

// Ad Campaigns › Rules & automation › Members: keep current members out of every new ad set (lib/ops/adsexclude.js).
export default async function MembersView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="Members shouldn’t see ads for what they already have.">
      <MembersSettings />
    </Shell>
  );
}
