import Shell, { opsUser } from '../Shell';
import { allTasks } from './AllTasks';

// This Week › All tasks (/ops/tasks?view=all): every task, who owns what and when it is due. One-off tasks are added here or on This Week;
// anything that happens every time a kind of program runs belongs in Workflows (Dec 18 2026)
export default async function TasksView({ searchParams }) {
  const user = await opsUser();
  const v = await allTasks(user, (await searchParams) || {});
  return (
    <Shell user={user} current="home" eyebrow="This Week" title="All tasks" desc="Every task, who has it and when it’s due. Add one-off tasks here; anything that should happen every time a kind of program runs belongs in Workflows.">
      <p className="ops-back"><a href="/ops">← This Week</a></p>
      {v.body}
    </Shell>
  );
}
