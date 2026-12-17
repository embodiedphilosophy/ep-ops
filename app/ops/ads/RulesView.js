import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import RulesSettings from './RulesSettings';
import MakePanel from './MakePanel';
import '../social/social.css';
import './ads.css';

// Ad Campaigns › Rules & automation › Morning rules: who pauses and raises budgets each morning (Make's Ad Agent, Ops or nobody), which campaigns they leave alone, and the stop switch.
// Directors change it; the Ads role reads. lib/ops/adsrulesby.js.
export default async function RulesView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors change, the Ads role reads" title="Ads"
      desc="Who pauses ad sets that aren’t selling and raises the ones that are, each morning.">
      <RulesSettings />
      <MakePanel />
    </Shell>
  );
}
