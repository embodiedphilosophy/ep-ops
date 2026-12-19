import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Uploads from './Uploads';
import '../social/social.css';
import '../marketing/marketing.css';
import './ads.css';

export const dynamic = 'force-dynamic';

// Ad Campaigns › Ad creative (Dec 19 2026, Jake: open it inside Ad Campaigns, not on another page). The same uploads the Library's
// Ad creative tab shows (app/ops/social/LibraryPage.js), here with Ad Campaigns' own menu down the left.
export default async function UploadsView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="campaigns" title="Ad creative">
      <div className="lib-ads">
        <p className="sub">The same pictures are also in the <a href="/ops/publish?view=library&amp;s=ads">Library’s Ad creative tab</a>, next to the rest of the art.</p>
        <Uploads />
      </div>
    </Shell>
  );
}
