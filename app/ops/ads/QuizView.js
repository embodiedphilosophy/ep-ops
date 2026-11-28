import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import Quiz from './Quiz';
import '../social/social.css';
import './ads.css';

// Ads › Quiz: who takes the Practice Report quiz, as anonymous counts (what they answer, which results are most common, over time, where they come from). Period chips: ?f=30|90|365|all.
// Directors and the Ads role. For reading only: nobody's own answers are ever shown, only how many people gave each.
export default async function QuizView({ searchParams }) {
  const user = await opsUser(canAds);
  const sp = await searchParams, f = String((Array.isArray(sp?.f) ? sp.f[0] : sp?.f) || '90');
  return (
    <Shell user={user} current="ads" eyebrow="Ads · directors and the Ads role" title="Ads"
      desc="Who takes the Practice Report quiz and what they answer. Only counts are shown, never anyone’s own answers, and nothing here is sent or posted.">
      <Quiz f={['30', '90', '365', 'all'].includes(f) ? f : '90'} />
    </Shell>
  );
}
