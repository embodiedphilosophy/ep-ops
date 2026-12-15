import Shell, { opsUser } from '../Shell';
import { isStaff } from '@/lib/ops/nav';
import { mentorshipCards } from '../helpdesk/Overview';

// Mentorship › This month: the Sahṛdaya Upāya year at a glance (reflections, skips, overdue steps, who still has to book, the next one-to-ones)
// and the study pods waiting for a yes. The cards are the ones Helpdesk's overview used to carry (built in ../helpdesk/Overview.js).
export default async function MentorshipOverview() {
  const user = await opsUser(isStaff);
  return (
    <Shell user={user} current="mentorship" eyebrow="Sahṛdaya Upāya" title="This month"
      desc="The mentee year, the one-to-ones and the pods at a glance. Each card opens the tab where the work is done.">
      <div className="st-grid">{await mentorshipCards(user)}</div>
    </Shell>
  );
}
