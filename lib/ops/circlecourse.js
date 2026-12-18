import { loadCalendar } from '../calendar';
import { createSpace, openCourseSpace, createSection, createLesson, updateLesson, listSections, circleGet, circleConfigured } from '../circle';
import { todayET } from '../events';
import { readPlain, addPlain, updateRow, ensureColumns, TABLES } from './store';
import { wanted, liveAllowed, SPACE_COL } from './circlesync';
import { byWhen } from './when';

// Standalone courses (track EVENT, e.g. Navarātri) get their own Circle home, made from the ops dashboard:
//   - a course space (one lesson per session, or per day of a multi-day course) for readings and replays
//   - an events space "<title> · Live sessions", where the Circle sync (circlesync.js) makes each live event
// Both are made private and hidden, and the lessons as drafts, so members see nothing until "Push to Circle".
// The two space IDs go on a new Circle Groups row (offering = the course's Series, or its first event ID);
// each session's lesson ID(s) go in Event Details → "Circle Lesson".
// Programs with a home already (Sādhana School, Wisdom School, Meditation Mondays) only get events.
export const COURSE_COL = 'circle_course_space_id';
// A program set up as a space (Dec 15 2026): its posts space, where members gather (its live sessions go in its events space, SPACE_COL)
export const HOME_COL = 'circle_home_space_id';
export const LESSON_COL = 'Circle Lesson';
export const COURSE_TRACKS = ['EVENT'];
const GROUPS = 'Circle Groups';
const lower = s => String(s || '').trim().toLowerCase();
const idsOf = v => String(v || '').split(/\s+/).filter(x => /^\d+$/.test(x));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const offeringOf = evs => evs[0]?.series || evs[0]?.sched_id || '';
export const isStandalone = evs => evs.length > 0 && evs.every(e => COURSE_TRACKS.includes(String(e.track).toUpperCase()));

// The program's own Circle Groups row (by its Series or one of its event IDs; a whole-track row doesn't count)
export async function courseRowFor(evs, { light = false } = {}) {
  const keys = new Set([...evs.map(e => e.series), ...evs.map(e => e.sched_id)].filter(Boolean).map(lower));
  const { rows } = await readPlain(GROUPS, { light });
  return rows.find(r => keys.has(lower(r.values.offering))) || null;
}

const sessionsOf = (cal, ids) => cal.filter(e => ids.includes(e.sched_id)).sort(byWhen);

// Make the course space, its live-sessions space and a draft lesson per session. Safe to press twice: a
// program that already has its own Circle Groups row is left alone.
// kind 'course' (the default, and the Circle tab's "Set up course in Circle"): a course space with a draft lesson per session.
// kind 'space' (a Course Library entry set up as a space, Dec 15 2026): a posts space where members gather. Either way an events space
// "<title> · Live sessions" takes the live sessions. From a Course Library entry (`fromEntry`) any program may have its own home and
// the entry's title is used; the Circle tab keeps its rule that only standalone courses do.
export async function setupCourse(ids, who, { kind = 'course', title: named = '', fromEntry = false } = {}) {
  if (!liveAllowed()) throw new Error('Circle is switched off for the dashboard (set CIRCLE_EVENT_SYNC=live in Vercel to allow it)');
  const cal = await loadCalendar({ fresh: true });
  const evs = sessionsOf(cal, ids);
  if (!evs.length) throw new Error('None of these sessions are on the Calendar');
  if (!fromEntry && !isStandalone(evs)) throw new Error('Only standalone courses get their own Circle space; this program’s events go in its existing space');
  if (!evs.every(e => e.sched_id)) throw new Error('Every session needs an event ID on the Schedule tab first');
  if (await courseRowFor(evs)) throw new Error('This program already has its Circle spaces (Settings → Circle spaces)');
  const title = String(named || evs[0].title).trim(), offering = offeringOf(evs), done = [];

  const home = kind === 'space'
    ? await createSpace({ name: title, space_type: 'basic' })
    : await createSpace({ name: title, space_type: 'course', course_setting: { course_type: 'structured', custom_lesson_label: 'session' } });
  if (!home?.id) throw new Error(kind === 'space' ? 'Circle made no space' : 'Circle made no course space');
  done.push(`Made the ${kind === 'space' ? 'space' : 'course space'} “${title}” (hidden, and kept out of Circle’s sidebar: members find it in My Course Library)`);
  const course = kind === 'space' ? null : home;
  const live = await createSpace({ name: `${title} · Live sessions`, space_type: 'event', event_auto_rsvp_enabled: true });
  if (!live?.id) throw new Error(`Circle made the ${kind === 'space' ? 'space' : 'course space'} (${home.id}) but not its live-sessions space`);
  done.push(`Made the events space “${title} · Live sessions” (hidden, and kept out of the sidebar)`);
  // Record the spaces straight away, so a failure below never leads to a second set
  await ensureColumns(GROUPS, ['offering', 'name', SPACE_COL, COURSE_COL, HOME_COL]);
  await addPlain(GROUPS, { offering, name: title, [SPACE_COL]: String(live.id), ...(course ? { [COURSE_COL]: String(course.id) } : { [HOME_COL]: String(home.id) }) }, { who });
  done.push(`Saved both on Settings → Circle spaces as “${offering}”`);
  if (!course) return { done, home: home.id, live: live.id, kind };

  const section = await createSection(course.id, 'Sessions');
  await ensureColumns(TABLES.details.title, [LESSON_COL], { headerRow: TABLES.details.headerRow });
  let n = 0;
  for (const ev of evs) {
    const w = wanted(ev, cal), made = [];
    for (const name of w.names) made.push((await createLesson(section.id, { name, body_html: ev.summary ? `<p>${esc(ev.summary)}</p>` : '' })).id);
    await updateRow('details', ev.sched_id, { [LESSON_COL]: made.join('\n') }, { who, create: true });
    n += made.length;
  }
  done.push(`Made ${n} draft lesson${n === 1 ? '' : 's'}`);
  return { done, course: course.id, home: course.id, live: live.id, kind };
}

// Part of "Push to Circle": unhide the course's two spaces, publish its lessons (making any for sessions
// added since) and keep lesson names in step with the sheet. Nothing to do for programs without a course space.
export async function publishCourse(ids, who) {
  const cal = await loadCalendar({ fresh: true });
  const evs = sessionsOf(cal, ids);
  const row = evs.length ? await courseRowFor(evs) : null;
  const courseId = row?.values[COURSE_COL];
  // A program set up as a space: make its two spaces visible to their members (its events are made and published by pushCircle)
  if (!courseId && row?.values[HOME_COL]) {
    try { await openCourseSpace(row.values[HOME_COL]); if (row.values[SPACE_COL]) await openCourseSpace(row.values[SPACE_COL]); return { done: ['Spaces open to their members (kept out of the sidebar: they find them in My Course Library)'], errors: [] }; }
    catch (e) { return { done: [], errors: [`Space: ${e.message}`] }; }
  }
  if (!courseId) return { done: [], errors: [] };
  const out = { done: [], errors: [] };
  try {
    await openCourseSpace(courseId);
    if (row.values[SPACE_COL]) await openCourseSpace(row.values[SPACE_COL]);
    out.done.push('Course spaces open to their members (kept out of the sidebar: they find the course in My Course Library)');
  } catch (e) { out.errors.push(`Course space: ${e.message}`); return out; }
  let section = null;
  for (const ev of evs) {
    const w = wanted(ev, cal), have = idsOf(ev.circle_lesson);
    try {
      const ids2 = [];
      for (const [i, name] of w.names.entries()) {
        if (have[i]) { await updateLesson(have[i], { name, status: 'published' }); ids2.push(have[i]); continue; }
        section ||= (await listSections(courseId))[0] || await createSection(courseId, 'Sessions');
        ids2.push(String((await createLesson(section.id, { name, status: 'published' })).id));
      }
      if (ids2.join('\n') !== have.join('\n')) await updateRow('details', ev.sched_id, { [LESSON_COL]: ids2.join('\n') }, { who, create: true });
      out.done.push(`Published ${w.names.length === 1 ? 'the lesson' : `${w.names.length} lessons`} for ${ev.sched_id}`);
    } catch (e) { out.errors.push(`${ev.sched_id} lesson: ${e.message}`); }
  }
  return out;
}

// A session's date or time changed (Program Design › Curriculum): a course's lessons follow the new order. Circle's API has no way to move a
// lesson, so the lessons keep their places and their names and descriptions move instead: the k-th lesson (in the order they were made,
// which is the order Circle shows) takes the k-th session. Only sessions still to come, each with one lesson, are moved (a past session's
// lesson may hold its replay), and only while every lesson involved holds just what Ops wrote; anything added in Circle stops it, with a note.
const bodyOf = ev => (ev.summary ? `<p>${esc(ev.summary)}</p>` : '');
export async function reorderLessons(ids, who) {
  const cal = await loadCalendar({ fresh: true });
  const evs = sessionsOf(cal, ids);
  const row = evs.length ? await courseRowFor(evs).catch(() => null) : null;
  if (!row?.values[COURSE_COL]) return '';
  const today = todayET(), up = evs.filter(e => e.date >= today && idsOf(e.circle_lesson).length === 1);
  const slots = up.map(e => idsOf(e.circle_lesson)[0]).sort((a, b) => Number(a) - Number(b));
  const moves = up.map((e, i) => ({ e, lesson: slots[i], now: idsOf(e.circle_lesson)[0] })).filter(x => x.lesson !== x.now);
  if (!moves.length) return '';
  if (!liveAllowed() || !circleConfigured()) return ' Circle isn’t switched on for the dashboard yet, so the course’s lessons keep their old order.';
  try {
    // Every lesson that would change must hold only what Ops wrote for its own session
    const byLesson = new Map(up.map(e => [idsOf(e.circle_lesson)[0], e]));
    for (const { lesson } of moves) {
      const got = await circleGet(`/course_lessons/${lesson}`), l = got?.course_lesson || got || {};
      const body = String(l.body_html || '').trim(), mine = byLesson.get(lesson);
      if (body && body !== bodyOf(mine)) return ` The course’s lessons in Circle have had things added there, so they keep their old order: drag “${l.name || 'the lesson'}” into place in Circle.`;
    }
    for (const { e, lesson } of moves) {
      await updateLesson(lesson, { name: wanted(e, cal).names[0], body_html: bodyOf(e) });
      await updateRow('details', e.sched_id, { [LESSON_COL]: lesson }, { who, create: true });
    }
    return ' Circle’s course lessons follow the new order.';
  } catch (e) { console.error('Lesson reorder failed', e.message); return ' Circle’s course lessons couldn’t be reordered just now; drag them into place in Circle.'; }
}
