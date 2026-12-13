import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// The Scaffolding (Dec 2026, was Publish › Newsletter): its own place; ?date= opens one issue (see app/ops/place.js)
export default function Page(props) { return renderPlace('scaffolding', props); }
