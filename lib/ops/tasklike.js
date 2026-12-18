// "Delete all like it" (Jake, 18 Dec 2026: "delete not only a task but every task like it when I know it's a repeated task").
// Which open tasks are like a given one:
//   - a repeating task: every open task of its series ([repeat:…], lib/ops/repeat.js);
//   - a task the daily sync made from a workflow step: that step's open tasks on the same kind's other sessions (e.g. one step on every
//     Meditation Monday). The step can be switched off too: otherwise the next morning would make it again for new sessions;
//   - otherwise: every open task with the same name (the part before " — Event (date)").
// Pure: no reads or writes here (scripts/ops-test/task-like.mjs checks the rules).
import { repeatOf, seriesTag } from './repeat.js';

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export const bareName = name => String(name || '').replace(/^\[[^\]]+\]\s*/, '').replace(/ \(superseded\)$/, '').split(' — ')[0].trim();
const epTag = desc => String(desc || '').match(/\[ep:([^:\]]+):([^:\]]+):([^\]]+)\]/);

// byId: calendar events by id, to tell which kind of program a workflow task's session is
export function likeTasks(task, all, byId = {}) {
  const rep = repeatOf(task.description);
  const step = !rep && stepOf(task, byId);
  const open = all.filter(t => !t.completed && !/ \(superseded\)$/.test(t.name || ''));
  const like = rep ? open.filter(t => String(t.description || '').includes(seriesTag(rep.how, rep.series)))
    // the same workflow step on this kind's other sessions (not a same-named step of another kind)
    : step ? open.filter(t => { const s = stepOf(t, byId); return s && s.slug === step.slug && s.track === step.track; })
    : open.filter(t => bareName(t.name).toLowerCase() === bareName(task.name).toLowerCase());
  const list = like.some(t => t.id === task.id) ? like : [task, ...like];
  return { by: rep ? 'series' : step ? 'step' : 'name', tasks: list.sort((a, b) => (a.due || '9').localeCompare(b.due || '9')) };
}

// The workflow step a task was made from: { track, slug } when the daily sync made it (createdBy ''), from its session's track
export function stepOf(task, byId) {
  if (task.createdBy !== '') return null;
  const m = epTag(task.description);
  const ev = m && byId[m[1]];
  return ev ? { track: String(ev.track || '').toUpperCase(), slug: m[2] } : null;
}
// The Workflows tab row for it: same kind (or ALL) and the same task name, switched on
export const findStep = (want, steps) => want && steps.find(s => s.active && slug(s.task) === want.slug && [want.track, 'ALL'].includes(String(s.track || '').toUpperCase())) || null;
