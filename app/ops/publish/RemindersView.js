import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import ReminderSends from './ReminderSends';
import '../social/social.css';
import '../email/email.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reminder sends — Embodied Philosophy', robots: { index: false, follow: false } };

export default async function Page() {
  const user = await opsUser(isStaff);
  return (
    <Shell user={user} current="programs" eyebrow="Programs · Delivery checks" title="Student reminders"
      desc="The reminder emails to students due in the next two weeks, from every rule, in date order. A rule that is off, or has no audience, sends nothing: those show in red. Teacher reminders are the next chip along.">
      <ReminderSends />
    </Shell>);
}
