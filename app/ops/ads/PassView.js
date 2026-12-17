import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import PassSettings from './PassSettings';
import '../social/social.css';
import './ads.css';

// Ad Campaigns › Rules & automation › Meditation Pass: what a drop-in or trial should cost, and where the weekly Monday ad goes (lib/ops/adspass.js).
export default async function PassView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="The Meditation Pass is judged on what each drop-in or free trial costs, not on return.">
      <PassSettings />
    </Shell>
  );
}
