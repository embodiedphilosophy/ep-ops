import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Marketing › Marketing Calendar (Dec 17 2026): everything that starts, goes out or needs starting, by the day (see app/ops/place.js)
export default function Page(props) { return renderPlace('marketing', props); }
