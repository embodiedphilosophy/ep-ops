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
    <Shell user={user} current="programs" eyebrow="Program Design" title="Student reminders"
      desc="The reminder emails to students due in the next two weeks, from every rule, in date order. A rule that is off, or has no audience, sends nothing: those show in red. Teacher reminders are in Teacher Outreach.">
      <p className="ops-more">Reminders are set up with each program: when a program is made in Program Design, every session gets an email an hour before it starts, scheduled in Kit, and anything that couldn’t be scheduled shows in red at the top of Needs filling in. This page is the weekly check that each one is set to go. Where a session is covered by a rule (who gets which reminder, and when), its audience and wording come from <a href="/ops/settings?view=templates&s=reminders">Settings › Templates › Student reminders</a>.</p>
      <ReminderSends />
    </Shell>);
}
