import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Suggestions from './Suggestions';
import Widen from './Widen';
import '../social/social.css';
import './ads.css';

// Ads › Suggestions: what is worth trying next, ranked, each with its evidence and a button that builds an unsent draft. Directors and the Ads role. Nothing here launches anything.
export default async function SuggestionsView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="Ideas for new targeting, new campaigns and campaigns worth running again, worked out from your own results. Each one can become a draft for you to read and edit. Nothing is sent to Meta until a person presses Launch.">
      <Suggestions />
      <Widen />
    </Shell>
  );
}
