import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Marketing › Campaigns (Dec 15 2026): launches, their promo emails, and their ads; the view comes from ?view= (see app/ops/place.js)
export default function Page(props) { return renderPlace('campaigns', props); }
