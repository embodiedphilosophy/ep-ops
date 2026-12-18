// Make a program's tasks as soon as Program Design saves it, not the next morning (Jake, 18 Dec 2026: tasks "automatically generated
// for that program" when it's built). Runs the same task sync the daily job runs (lib/ops/tasks.js syncTasks), after the response is
// sent, so saving stays quick. Only where tasks live in the dashboard's database: without it tasks come from Motion, read only.
// One run at a time per server: a second save while one is running is covered by that run or the daily job.
import { after } from 'next/server';
import { taskBackend } from './taskstore';

const RUNNING = Symbol.for('ep.ops.taskSyncSoon');
export function syncTasksSoon(why = '') {
  if (taskBackend() !== 'database') return false;
  try {
    after(async () => {
      if (globalThis[RUNNING]) return;
      globalThis[RUNNING] = true;
      try {
        const { syncTasks } = await import('./tasks');
        const r = await syncTasks();
        console.log('Tasks made after a save', why, `${r.created} new, ${r.moved} moved, ${r.retired} closed`);
      } catch (e) { console.error('Tasks after a save failed', why, e.message); }
      finally { globalThis[RUNNING] = false; }
    });
    return true;
  } catch { return false; }
}
