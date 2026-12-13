import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import { statusCards, planLine } from '@/lib/ops/socialcards';
import PublishCalendar from './PublishCalendar';
import '../social/social.css';
import '../email/email.css';
import './publish.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Social — Embodied Philosophy', robots: { index: false, follow: false } };

// Social › Calendar: the social posts only, with the four status cards of the Social calendar
export default async function Page() {
  const user = await opsUser(isStaff);
  const cards = await statusCards(user);
  return (
    <Shell user={user} current="publish">
      <PublishCalendar socialProps={{ cards: cards.cards, reviewCount: cards.reviewCount, dateLine: planLine() }} />
    </Shell>
  );
}
