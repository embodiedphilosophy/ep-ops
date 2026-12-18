// Tasks with where they came from (lib/ops/taskorigin.js), for the task lists. Cached reads only: Task Groups, the Workflows tab, Workflow Names.
import { readAssign } from './taskgroups';
import { readWorkflows } from './workflowstab';
import { customNames } from './workflownames';
import { nameOf } from './workflows';
import { originOf } from './taskorigin';

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export async function withOrigins(tasks, cal) {
  const [assign, wf, names] = await Promise.all([readAssign(), readWorkflows().then(w => w.steps).catch(() => []), customNames()]);
  const addedSteps = new Set(wf.filter(s => s.active && /^K-/.test(s.track)).map(s => `${s.track}|${slug(s.task)}`));
  const defaults = Object.fromEntries(cal.filter(e => e.program).map(e => [String(e.track).toUpperCase(), e.program]));
  const byId = Object.fromEntries(cal.map(e => [e.id, e])), bySeries = {};
  for (const e of [...cal].sort((a, b) => a.date.localeCompare(b.date))) if (e.series && !bySeries[e.series]) bySeries[e.series] = e;
  const ctx = { byId, bySeries, assign, addedSteps, nameOf: k => nameOf(k, defaults, names) };
  return tasks.map(t => ({ ...t, origin: originOf(t, ctx) }));
}
