import { redirect } from 'next/navigation';
import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// staff (was People): one of the places, Director & GM only; the view comes from ?view= (see app/ops/place.js). One person is a record: /ops/staff/[id].
const first = v => (Array.isArray(v) ? v[0] : v) || '';
export default async function Page(props) {
  const sp = (await props.searchParams) || {};
  // the older addresses that named a person (?email=) open their record (the Teacher profiles page); Onboarding keeps ?email= for its picker
  // Invitations, onboarding and bio review are Teachers now (an address that still names one is sent there)
  if (['invitations', 'onboarding', 'review'].includes(first(sp.view))) redirect(`/ops/teachers?view=${first(sp.view)}`);
  if (first(sp.email) && !first(sp.view) && first(sp.tab) !== 'onboarding') redirect(`/ops/staff/${encodeURIComponent(first(sp.email).toLowerCase())}?tab=profile`);
  return renderPlace('staff', props);
}
