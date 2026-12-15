import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Mentorship (Dec 2026): everything about the Sahṛdaya Upāya mentorship, once spread over Helpdesk and Settings; the view comes from ?view= (see app/ops/place.js)
export default function Page(props) { return renderPlace('mentorship', props); }
