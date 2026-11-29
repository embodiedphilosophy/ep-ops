import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Autonomy from './Autonomy';
import '../social/social.css';
import './ads.css';

// Ads › Autonomy: what Ops may change in Meta by itself, one step at a time. Directors and the Ads role can read it; directors change it.
export default async function AutonomyView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors change, the Ads role reads" title="Ads"
      desc="Every automatic change starts as a recommendation. Here you decide, one step at a time, what Ops may do in Meta by itself, and you can stop all of it with one button.">
      <Autonomy />
    </Shell>
  );
}
