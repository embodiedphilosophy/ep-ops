import { canEditEvents, canEditSite } from '@/lib/ops/nav';
import Shell, { opsUser } from '../Shell';
import SiteEditor from '../content/SiteEditor';
import { RETREAT_TABLES } from '@/lib/ops/sitetables';
import RetreatBookings from './RetreatBookings';

// Support › Retreat Bookings (Dec 17 2026, was Programs › Retreats): places left per room type, every guest, room assignments and balance links (lib/ops/retreats.js), and below them
// what is sold (places, prices, Kit products), which was Settings › Website copy › Retreat places / Retreat checkout until Dec 2026.
const first = v => (Array.isArray(v) ? v[0] : v) || '';
export default async function RetreatsView({ searchParams }) {
  const user = await opsUser(u => canEditEvents(u));
  const sp = (await searchParams) || {}, keys = RETREAT_TABLES.map(t => t.key), t = keys.includes(first(sp.t)) ? first(sp.t) : keys[0];
  return (
    <Shell user={user} current="retreats" eyebrow="Support" title="Retreat Bookings">
      <RetreatBookings />
      {canEditSite(user) && (
        <section className="ops-col" id="what-is-sold" style={{ marginTop: 28 }}>
          <h2>What is sold</h2>
          <p className="ops-more">Places and prices per room type, and the Kit checkout behind each. The retreat pages on the website read these.</p>
          <SiteEditor key={t} only={keys} initial={t} base="/ops/retreats?" />
        </section>
      )}
    </Shell>
  );
}
