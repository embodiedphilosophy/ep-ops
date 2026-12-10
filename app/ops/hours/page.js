import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/ops/auth';
import { isStaff, isDirectorOrGM } from '@/lib/ops/nav';

export const dynamic = 'force-dynamic';

// "My hours": every staff member's own hours. The Director and GM see everyone's on Staff; the rest open their own record's Hours tab.
export default async function Page() {
  const user = await currentUser();
  if (!user) redirect('/ops/login');
  if (!isStaff(user)) redirect('/ops');
  redirect(isDirectorOrGM(user) ? '/ops/staff?view=hours' : `/ops/staff/${encodeURIComponent(String(user.email).toLowerCase())}?tab=hours`);
}
