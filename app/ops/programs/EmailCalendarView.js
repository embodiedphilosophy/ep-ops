import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import { EmailCalendar } from '../email/EmailCalendar';
import '../ads/ads.css';
import '../marketing/marketing.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Email calendar — Embodied Philosophy', robots: { index: false, follow: false } };

// Email Promotions › Email calendar (Dec 17 2026: in the Marketing Calendar's look): every email by the day it goes out, with program
// sessions, launch dates and ads as layers. Drag a planned email to move it; scheduled emails ask first.
export default async function Page() {
  const user = await opsUser(isStaff);
  return (
    <Shell user={user} current="emails" eyebrow="Email Promotions" title="Email calendar"
      desc="Every email by the day it goes out, with program sessions, launch dates and ads around it. Drag a planned email to move it; scheduled ones ask first.">
      <EmailCalendar />
    </Shell>);
}
