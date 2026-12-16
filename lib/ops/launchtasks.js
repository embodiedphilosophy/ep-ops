// A Campaigns launch's task steps (the "task" steps of its Playbook, e.g. "Collect the teacher's three promo blurbs") as real tasks.
// They used to live only inside the launch's row (steps_json on the Launches tab) and never reached Today. Now the daily job makes
// each one a task like any other, dated from the launch (Playbook steps count from the Launch date), tagged [ep:L001:…] so a
// program's Tasks and the Plan can find them. Only reads here; the job writes them through lib/ops/tasks.js.
import { readPlain, updatePlain } from './store';
import { tagOf, eventIdFromTag, parseTag, slug } from './tasks';
import { listTasks, updateTask } from './taskstore';
import { todayET } from '../events';
import { addDays, moveLaunchTasks } from './plan';

const parse = (s, d) => { try { return JSON.parse(s || '') ?? d; } catch { return d; } };
const OWNER = 'Marketing'; // who a launch task goes to when the step names nobody

// light: a cached read, for pages that only display (saves and the daily job read fresh)
export async function launchRows({ light = false } = {}) {
  const t = await readPlain('Launches', { light }).catch(() => null);
  return (t?.rows || []).map(r => ({ ...r.values, _row: r.row, steps: parse(r.values.steps_json, []), dates: parse(r.values.dates_json, {}) }));
}

// Every task a launch's task steps imply, for launches still going (not Done), due within the daily job's window
export async function expectedLaunchTasks({ ahead = 30, behind = 3 } = {}) {
  const from = addDays(todayET(), -behind), to = addDays(todayET(), ahead), out = [];
  for (const l of await launchRows()) {
    if (!l.id || /^done$/i.test(l.status || '')) continue;
    for (const s of l.steps) {
      if (s.type !== 'task' || !s.date || s.date < from || s.date > to) continue;
      const who = s.owner || OWNER;
      out.push({ due: s.date, label: who, event: null, name: `${s.step} — ${l.name}`, tag: tagOf(l.id, s.step, who),
        description: `A step of the launch “${l.name}”.\nOpen it in Program Design › the program › Promotion.\n\n${tagOf(l.id, s.step, who)}` });
    }
  }
  return out;
}

// The Launch date moved by `shift` days: this launch's open tasks move with it (done ones stay done) and its task steps are re-dated.
// apply = false only says what would move, so the screen can list anything left less than 3 days away before confirming.
export async function shiftLaunch(launch, shift, { apply, who }) {
  const today = todayET();
  // A task made from a step is dated from the step: the new date is the step's date + shift, so trying again after a failure gives the same answer
  const stepFor = t => launch.steps.find(s => s.type === 'task' && parseTag(t.description)?.key === `${launch.id}:${slug(s.step)}`);
  const mine = (await listTasks({ fresh: true })).filter(t => eventIdFromTag(t.description) === launch.id).map(t => ({ ...t, due: stepFor(t)?.date || t.due }));
  const plan = moveLaunchTasks(mine, shift, today);
  if (!apply) return plan;
  for (const m of plan.moved) await updateTask(m.id, { due: m.to });
  const steps = launch.steps.map(s => s.type === 'task' && s.date ? { ...s, date: addDays(s.date, shift) } : s);
  if (JSON.stringify(steps) !== JSON.stringify(launch.steps)) {
    await updatePlain('Launches', launch._row, { steps_json: JSON.stringify(steps), updated_by: who, updated_at: new Date().toISOString() }, { before: { steps_json: launch.steps_json }, who });
  }
  return plan;
}
