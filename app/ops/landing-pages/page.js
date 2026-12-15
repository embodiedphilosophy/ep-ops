import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Website › Landing Pages (Dec 15 2026): the /lp/ pages (see app/ops/place.js)
export default function Page(props) { return renderPlace('landing-pages', props); }
