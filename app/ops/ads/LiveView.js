import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import LiveBoard from './LiveBoard';
import FloorLine from './FloorLine';
import '../social/social.css';
import './ads.css';

// Ad Campaigns › Live in Meta (the first tab): what is running in the Meta account, whether it is working, and the buttons to change it. Directors and the Ads role.
export default async function LiveView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="What is running in your Meta account, whether it is making money, and what to change today.">
      <LiveBoard />
      <FloorLine director={!!user.director} />
    </Shell>
  );
}
