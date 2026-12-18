import { renderPlace } from '../place';

export const dynamic = 'force-dynamic';

// Programming › Tasks & Workflows (Dec 18 2026): All tasks and Workflows (see app/ops/place.js)
export default function Page(props) { return renderPlace('tasks', props); }
