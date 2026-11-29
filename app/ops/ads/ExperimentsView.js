import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Experiments from './Experiments';
import '../social/social.css';
import './ads.css';

// Ads › Experiments: what to test next, what is being tested, and the findings of everything tested so far. Directors and the Ads role. Ops proposes and reads; only a person starts anything.
export default async function ExperimentsView() {
  const user = await opsUser(canAds);
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="Ideas worth testing, what is being tested now, and a record of everything that was tried: what it was, why, the numbers and what came of it. Ops reads the results; a person always starts a test.">
      <Experiments />
    </Shell>
  );
}
