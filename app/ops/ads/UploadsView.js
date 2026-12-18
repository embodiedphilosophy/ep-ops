import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Uploads from './Uploads';
import '../marketing/marketing.css';

// Ad Campaigns › Ad creative (Dec 18 2026): pictures and videos uploaded for whoever builds the ads. Directors and the Ads role.
export default async function UploadsView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="campaigns" eyebrow="Ad Campaigns" title="Ad creative"
      desc="Pictures and videos for the ads. Upload them here with a note; whoever builds the ads uses them and marks them used. Pictures also show up when choosing a campaign’s pictures.">
      <Uploads />
    </Shell>
  );
}
