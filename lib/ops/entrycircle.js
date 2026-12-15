// Push to Circle from a Course Library entry (Dec 15 2026, Jake): the program is designed in Ops and its home in Circle is built from
// it, never the other way. The entry says whether the program is a course or a space (circle_home); its sessions are the program's on
// the Master Schedule. Everything here writes to Circle only when CIRCLE_EVENT_SYNC=live (lib/ops/circlesync.js liveAllowed).
//   pushEntry     builds the home if there is none (hidden, lessons as drafts), else keeps its name in step with the entry
//   publishEntry  makes the live sessions, publishes the lessons and unhides the spaces (the Circle tab's "Push to Circle")
import { loadCalendar } from '../calendar';
import { updateSpace } from '../circle';
import { getOffering, saveOffering } from './offerings';
import { liveAllowed, pushCircle, SPACE_COL } from './circlesync';
import { setupCourse, publishCourse, courseRowFor, COURSE_COL, HOME_COL } from './circlecourse';

const OFF = 'Circle writes are switched off for Ops. Turn on CIRCLE_EVENT_SYNC=live in Vercel to let this button build in Circle.';
const log = (o, who, what) => { o.history = [{ at: new Date().toISOString(), who, what }, ...(o.history || [])].slice(0, 30); };

// The program's sessions (still on, in date order) for an entry
export async function sessionsFor(o) {
  const key = String(o.series || '').toLowerCase();
  if (!key) return [];
  const cal = await loadCalendar({ fresh: true });
  return cal.filter(e => e.sched_id && !/cancel/i.test(e.status || '') && (String(e.series || '').toLowerCase() === key || e.sched_id.toLowerCase() === key))
    .sort((a, b) => a.date.localeCompare(b.date));
}


export async function pushEntry(id, who) {
  if (!liveAllowed()) throw new Error(OFF);
  const o = await getOffering(id);
  if (!o) throw new Error('That entry isn’t in the Course Library any more.');
  if (!o.circle_home) throw new Error('Choose whether it’s a course or a space first.');
  if (!String(o.title || '').trim()) throw new Error('Give it a title first.');
  const evs = await sessionsFor(o);
  // An entry linked to a Circle course from before (no program sessions): only its name can be kept in step
  if (!evs.length) {
    const linked = o.circle_course_id || o.circle_space_id;
    if (!linked) throw new Error('This entry isn’t tied to a program with sessions on the Master Schedule, so there’s nothing to build in Circle yet.');
    await updateSpace(linked, { name: o.title });
    log(o, who, 'Updated its name in Circle'); await saveOffering(o);
    return { offering: o, done: [`Renamed the Circle space “${o.title}”`] };
  }
  const row = await courseRowFor(evs);
  if (!row) {
    const r = await setupCourse(evs.map(e => e.sched_id), who, { kind: o.circle_home, title: o.title, fromEntry: true });
    if (o.circle_home === 'space') o.circle_space_id = String(r.home); else o.circle_course_id = String(r.home);
    log(o, who, `Built its ${o.circle_home === 'space' ? 'space' : 'course'} in Circle (hidden)`);
    await saveOffering(o);
    return { offering: o, done: [...r.done, 'Members can’t see it yet: press Publish in Circle when it’s ready.'] };
  }
  // Already built: keep the names in step, and say if the kind on the entry no longer matches what Circle has
  const isCourse = !!row.values[COURSE_COL], home = row.values[COURSE_COL] || row.values[HOME_COL];
  if ((o.circle_home === 'course') !== isCourse) throw new Error(`It was built in Circle as a ${isCourse ? 'course' : 'space'}. To make it a ${o.circle_home} instead, change it in Circle by hand, or set it back to ${isCourse ? 'a course' : 'a space'} here.`);
  const done = [];
  if (home) { await updateSpace(home, { name: o.title }); done.push(`Named the ${isCourse ? 'course space' : 'space'} “${o.title}”`); }
  if (row.values[SPACE_COL]) { await updateSpace(row.values[SPACE_COL], { name: `${o.title} · Live sessions` }); done.push('Named its live-sessions space to match'); }
  if (isCourse && !o.circle_course_id) o.circle_course_id = String(home);
  if (!isCourse && !o.circle_space_id) o.circle_space_id = String(home);
  log(o, who, 'Brought its names in Circle in step'); await saveOffering(o);
  return { offering: o, done };
}

export async function publishEntry(id, who) {
  if (!liveAllowed()) throw new Error(OFF);
  const o = await getOffering(id);
  if (!o) throw new Error('That entry isn’t in the Course Library any more.');
  const evs = await sessionsFor(o);
  if (!evs.length || !(await courseRowFor(evs))) throw new Error('Push it to Circle first: it has no home there yet.');
  const ids = evs.map(e => e.sched_id);
  const r = await pushCircle(ids);
  if (!r.errors.length) { const c = await publishCourse(ids, who); r.done.push(...c.done); r.errors.push(...c.errors); }
  log(o, who, r.errors.length ? 'Tried to publish in Circle' : 'Published in Circle'); await saveOffering(o);
  return { offering: o, done: r.done, errors: r.errors, note: r.errors.length ? r.errors.join(' · ') : 'Published in Circle: members can see it now.' };
}
