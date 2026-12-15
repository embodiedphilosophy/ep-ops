import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Website › Course Library (Dec 15 2026): the website's course catalog and the member Library in Circle (see app/ops/place.js)
export default function Page(props) { return renderPlace('course-library', props); }
