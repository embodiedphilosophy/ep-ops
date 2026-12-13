import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import { EmailCalendar } from '../email/EmailCalendar';
import { EmailViews } from '../email/EmailKit';
import '../social/social.css';
import '../email/email.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Email calendar — Embodied Philosophy', robots: { index: false, follow: false } };

// Programs › Launch emails › Email calendar (Dec 2026, was the Email kind of Publish › Calendar): every email by the day it goes out; drag one to move it
export default async function Page() {
  const user = await opsUser(isStaff);
  return (
    <Shell user={user} current="programs" eyebrow="Programs · Launch emails" title="Email calendar"
      desc="Every email by the day it goes out, coloured by programme. Drag a draft to move it; scheduled emails ask first." head={<EmailViews on="calendar" />}>
      <EmailCalendar embedded />
    </Shell>);
}
