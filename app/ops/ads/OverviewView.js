import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Overview from './Overview';
import '../social/social.css';
import './ads.css';

// Ads › Overview (the first tab): is anything wrong, what is waiting, the revenue floor, and how the parts of Ads fit together. Directors and the Ads role.
export default async function OverviewView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="Meta ads for EP’s launches: what needs a look, what is waiting for you, and whether the ads are on pace this month.">
      <Overview director={!!user.director} />
    </Shell>
  );
}
