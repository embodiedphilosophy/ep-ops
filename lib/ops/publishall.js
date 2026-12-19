// One button for everywhere a Course Library entry appears (Dec 19 2026, Jake: "Publish to the Course Library" didn't say it reaches
// the website, the member Library and Circle). The catalog row is the website card and the member Library entry (both read it); Circle
// is the course or space. The catalog is published first; a Circle step that fails never undoes it, and each step says what it did.
import { publish } from './libraryactions';
import { pushEntry, publishEntry, sessionsFor } from './entrycircle';
import { liveAllowed } from './circlesync';
import { getOffering } from './offerings';
import { placesFor, placesLine } from './library';

export async function publishEverywhere(id, who, { update = false, circle = true } = {}) {
  const first = await publish(id, who, { update });
  const o = first.offering, lines = [`${update ? 'Updated' : 'Published'} on ${placesLine(placesFor({ ...o, circle_home: '' }))}.`], problems = [];
  if (!o.circle_home) lines.push('Not sent to Circle: choose whether it’s a course or a space first.');
  else if (!circle) lines.push('Circle wasn’t changed: only Jacob, Irene and Floss can change Circle from here.');
  else if (!liveAllowed()) problems.push('Circle wasn’t changed: Circle writes are switched off for Ops (CIRCLE_EVENT_SYNC).');
  else {
    try {
      const hasSessions = (await sessionsFor(o)).length > 0, linked = o.circle_course_id || o.circle_space_id;
      if (!hasSessions && !linked) lines.push('Not in Circle yet: it isn’t tied to a program with sessions, so there’s nothing to build there.');
      else {
        const pushed = await pushEntry(id, who); lines.push(...(pushed.done || []));
        // A program's lessons and live sessions are shown to members; an older course already in Circle only has its name kept in step
        if (hasSessions) { const pub = await publishEntry(id, who); lines.push(...(pub.done || [])); problems.push(...(pub.errors || [])); }
      }
    } catch (e) { problems.push(`Circle: ${e.message}`); }
  }
  const offering = await getOffering(id);
  return { offering, done: lines, errors: problems, note: [...lines, ...problems].join(' '), sheetRow: first.sheetRow };
}
