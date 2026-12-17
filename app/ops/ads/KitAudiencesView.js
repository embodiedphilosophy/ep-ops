import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import KitAudiences from './KitAudiences';
import SiteEditor from '../content/SiteEditor';
import '../social/social.css';
import './ads.css';

// Ad Campaigns › Rules & automation › Kit audiences: the Kit tags and segments sent to Meta each day as customer-list audiences (lib/ops/adskitsync.js). The table is the Ads Audiences tab.
export default async function KitAudiencesView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="Keep Meta’s audiences in step with your Kit lists, so ads reach the right people and leave members alone.">
      <KitAudiences />
      <SiteEditor only={['audiences']} initial="audiences" base="/ops/campaigns?panel=rules&part=kit&" />
    </Shell>
  );
}
