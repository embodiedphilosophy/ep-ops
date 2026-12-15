import { canEditEvents } from '@/lib/ops/nav';
import Shell, { opsUser } from '../Shell';
import RetreatBookings from './RetreatBookings';

// Programs › Retreats: places left per room type, every guest, room assignments and balance links (lib/ops/retreats.js).
// What is sold (places, prices, Kit products) is set in Settings › Website copy › Retreat places / Retreat checkout.
export default async function RetreatsView() {
  const user = await opsUser(u => canEditEvents(u));
  return (
    <Shell user={user} current="programs" eyebrow="Programs" title="Retreat bookings">
      <RetreatBookings />
    </Shell>
  );
}
