import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import { statusCards, planLine } from '@/lib/ops/socialcards';
import PublishCalendar from './PublishCalendar';
import '../social/social.css';
import '../email/email.css';
import './publish.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Social — Embodied Philosophy', robots: { index: false, follow: false } };
const first = v => (Array.isArray(v) ? v[0] : v) || '';

// Social › Calendar: the social posts only, with the four status cards of the Social calendar. Social › Compose (ComposeView) is this
// page with the composer open as a popup over it.
export default async function Page({ searchParams, compose = false } = {}) {
  const user = await opsUser(isStaff);
  const sp = (await searchParams) || {};
  const cards = await statusCards(user);
  const open = compose ? { row: first(sp.row), type: first(sp.type), date: first(sp.date), seeded: !!sp.seed } : null;
  return (
    <Shell user={user} current="publish">
      <PublishCalendar compose={open} socialProps={{ cards: cards.cards, reviewCount: cards.reviewCount, dateLine: planLine() }} />
    </Shell>
  );
}
