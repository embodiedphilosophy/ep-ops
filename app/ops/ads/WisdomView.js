import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import WisdomSettings from './WisdomSettings';
import '../social/social.css';
import './ads.css';

// Ad Campaigns › Rules & automation › Wisdom drafts: the monthly lecture campaign and the drop-in retargeting, drafted ahead (lib/ops/adsdrafts.js).
export default async function WisdomView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="Draft each monthly Wisdom School lecture’s campaign, and the week of retargeting after it, from a template.">
      <WisdomSettings />
    </Shell>
  );
}
