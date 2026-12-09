import { CIRCLE_TRACKS } from './eventfields';
import { runCircleSync, liveAllowed, needsCircle } from './circlesync';
import { loadCalendar } from '../calendar';
import { circleConfigured } from '../circle';

// After a save, bring the changed sessions' Circle events in step (time, title, description), so nobody has to press anything.
// Only when Circle is switched on for the dashboard (CIRCLE_EVENT_SYNC=live); new events are still made as drafts, and publishing
// stays "Push to Circle". Never fails the save: a Circle problem comes back as a sentence.
export async function followCircle(sessions) {
  const maybe = new Set(sessions.filter(s => CIRCLE_TRACKS.includes(s.track)).map(s => s.id));
  if (!maybe.size) return '';
  // Only the sessions actually taught in Circle (a pasted Zoom link, or "Where it happens", keeps a session out)
  const cal = await loadCalendar().catch(() => []);
  const ids = cal.filter(e => maybe.has(e.sched_id) && needsCircle(e)).map(e => e.sched_id);
  if (!ids.length) return '';
  if (!liveAllowed() || !circleConfigured()) return ' Circle isn’t switched on for the dashboard yet, so Circle wasn’t changed.';
  try {
    const out = await runCircleSync({ dry: false, only: ids });
    if (out.errors.length) return ` Circle: ${out.errors[0]}`;
    if (out.flags.length) return ` Circle needs a look: ${out.flags[0].replace(/^E\d+ \S+ /, '')}`;
    return out.done.length ? ' Circle is updated too.' : '';
  } catch (e) { console.error('Circle follow failed', e.message); return ' Circle couldn’t be updated just now; the daily job will try again.'; }
}

