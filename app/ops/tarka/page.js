import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tarka — EP Ops', robots: { index: false, follow: false } };

// Tarka › Republishing (Dec 2026): its own place; the view comes from ?view= (see app/ops/place.js)
export default function Page(props) { return renderPlace('tarka', props); }
