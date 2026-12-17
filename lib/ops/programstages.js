// Program Design's front page: how far each program is through the 8 stages, in the board's order. A light read of what the page
// already has for every program (its sessions, its Course Library entry, its landing page, its launch and Circle); the program's own
// page (lib/ops/programtree.js) is the full check. 'd' done, 'h' under way, '' not started.
import { foundationOf } from './foundation';

export const STAGES = ['Program Details', 'Curriculum', 'Teachers', 'Mood & words', 'Pages', 'Promotion', 'Delivery', 'After'];

const level = (done, total) => (total > 0 && done >= total ? 'd' : done > 0 ? 'h' : '');

export function stagesOf({ r, entry, hasPage, launch, circle, today }) {
  const evs = (r.events || []).filter(e => e.sched_id);
  const f = entry ? foundationOf(entry) : null;
  const fCount = f ? [f.title, f.short, f.ptype, f.runs, f.genre, f.audience].filter(Boolean).length : 0;
  const named = evs.filter(e => e.module_title).length, taught = evs.filter(e => String(e.teachers || '').trim()).length;
  const pagesDone = (hasPage ? 1 : 0) + (entry && (entry.circle_course_id || entry.checkout_url || entry.status === 'published') ? 1 : 0);
  const promo = launch ? (launch.scheduled >= launch.emails && launch.emails > 0 ? 'd' : 'h') : '';
  const delivery = circle && circle.state === 'ok' ? 'd' : circle && circle.state === 'soon' ? 'h' : '';
  const past = evs.filter(e => (e.end_date || e.date) < today && (e.replay_link || e.video_id)).length;
  return [level(fCount, 4), level(named, evs.length), level(taught, evs.length), '', level(pagesDone, 2), promo, delivery, evs.length && past === evs.length ? 'd' : past ? 'h' : ''];
}

export const stageWords = s => {
  const d = s.filter(x => x === 'd').length, h = s.filter(x => x === 'h').length;
  return d ? `${d} of 8 stages done${h ? `, ${h} in progress` : ''}` : h ? `Under way, ${h} stage${h === 1 ? '' : 's'} in progress` : 'Not started';
};
