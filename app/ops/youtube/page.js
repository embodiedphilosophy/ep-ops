import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// YouTube (Dec 2026, was Publish › Video): its own place; the view comes from ?view= (see app/ops/place.js)
export default function Page(props) { return renderPlace('youtube', props); }
