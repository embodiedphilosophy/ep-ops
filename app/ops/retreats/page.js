import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Support › Retreat Bookings (Dec 17 2026, was Program Design › Retreat bookings; see app/ops/place.js)
export default function Page(props) { return renderPlace('retreats', props); }
