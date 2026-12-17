import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import PwycPlanSettings from './PwycPlanSettings';
import '../social/social.css';
import './ads.css';

// Ad Campaigns › Rules & automation › Pay-what-you-can plan: whether the day-8 changes happen by themselves (lib/ops/adsproposals.js).
export default async function PwycPlanView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors change, the Ads role reads" title="Ads"
      desc="Whether the pay-what-you-can plan changes by itself when a course is failing or doing well.">
      <PwycPlanSettings />
    </Shell>
  );
}
