import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Marketing › Performance (Dec 17 2026): emails, the Practice Report and ads together (see app/ops/place.js)
export default function Page(props) { return renderPlace('ads', props); }
