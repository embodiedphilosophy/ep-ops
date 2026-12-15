import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Programming › Master Schedule (Dec 15 2026): the month calendars, every program, every session (see app/ops/place.js)
export default function Page(props) { return renderPlace('schedule', props); }
