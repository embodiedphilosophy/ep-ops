// Where a task came from (Jake, 18 Dec 2026: "how do we really make a distinction between tasks and workflows?"). A workflow is the
// recipe for a kind of program; a task is one real thing to do. Every task says which it is:
//   workflow  made by the daily sync from a workflow step for a session ([ep:<event>:…], created_by ''): the kind whose steps made it
//   launch    a launch run-up's step ([ep:L…])
//   app       made by another part of Ops (created_by names it: "YouTube pipeline", "Errors & Fixes (…)")
//   motion    copied from Motion
//   hand      added by someone (created_by is their name); with its session or program, so it can become a workflow step
// Pure: no reads (scripts/ops-test/task-origin.mjs checks the rules).
import { kindOfEvent, progOf } from './taskgroups.js';

const epOf = desc => String(desc || '').match(/\[ep:([^:\]]+):([^:\]]+):([^\]]+)\]/);

// byId: calendar events by id; bySeries: a program's first session by series; assign: Task Groups; addedSteps: Set of "K-…|task-slug" for
// added kinds' steps (a session in an added kind is made from that kind's step when it has one); names: { kind: name }
export function originOf(t, { byId = {}, bySeries = {}, assign = {}, addedSteps = new Set(), nameOf = k => k } = {}) {
  const by = String(t.createdBy ?? '');
  const ep = epOf(t.description);
  if (by === '' && ep) {
    if (/^L\d+/i.test(ep[1])) return { type: 'launch' };
    const ev = byId[ep[1]];
    if (!ev) return { type: 'app' };
    const kind = kindOfEvent(ev, assign);
    const key = /^K-/.test(kind) && addedSteps.has(`${kind}|${ep[2]}`) ? kind : String(ev.track || '').toUpperCase();
    return { type: 'workflow', kind: key, kindName: nameOf(key) };
  }
  if (by === '') return { type: 'app' };
  if (by === 'Motion import') return { type: 'motion' };
  if (!/^[A-Z][\p{L}'’-]+(?: [\p{L}'’-]+)+$/u.test(by)) return { type: 'app', by: by.replace(/\s*\(.*\)$/, '') };
  // Added by someone: its session or program, if it has one (so it can become a workflow step)
  const series = progOf(t.description);
  const ev = series ? bySeries[series] : ep && byId[ep[1]];
  return { type: 'hand', by, ...(ev ? { kind: kindOfEvent(ev, assign), whole: !!series, event: ev.id, eventDate: ev.date } : {}) };
}

// How the task list says it
export function originLabel(o) {
  if (!o) return '';
  if (o.type === 'workflow') return `from the ${o.kindName} workflow`;
  if (o.type === 'launch') return 'from a launch run-up';
  if (o.type === 'motion') return 'from Motion';
  if (o.type === 'app') return o.by ? `made by ${o.by}` : 'made by Ops';
  return `added by ${String(o.by).split(' ')[0]}`;
}
