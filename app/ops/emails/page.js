import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Marketing › Email Promotions (Dec 17 2026): every promotional email by state, and the launch and promo-email tools (see app/ops/place.js)
export default function Page(props) { return renderPlace('emails', props); }
