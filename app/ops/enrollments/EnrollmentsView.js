import { isStaff } from '@/lib/ops/nav';
import Shell, { opsUser } from '../Shell';
import Enrollments from './Enrollments';

// Programming › Enrollments (Dec 19 2026): the programs launching now, then every membership level, counted live from Kit
// (lib/ops/enrollments.js; the page asks /api/ops/enrollments again every minute).
export default async function EnrollmentsView() {
  const user = await opsUser(u => isStaff(u));
  return (
    <Shell user={user} current="enrollments" eyebrow="Programming" title="Enrollments"
      desc="Who is enrolled right now, in each program launching and at each membership level. Counted live from Kit, where every checkout lands within a minute.">
      <Enrollments />
    </Shell>
  );
}
