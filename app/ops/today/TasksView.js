import Shell, { opsUser } from '../Shell';
import { allTasks } from './AllTasks';

// Programming › Tasks & Workflows › All tasks: the whole task list, who owns what and when it is due (was Today's second tab)
export default async function TasksView({ searchParams }) {
  const user = await opsUser();
  const v = await allTasks(user, (await searchParams) || {});
  return (
    <Shell user={user} current="tasks" eyebrow="Programming" title="Tasks & Workflows" desc="The whole task list, who owns what and when it is due." head={v.head}>
      {v.eyebrow && <p className="ops-meta">{v.eyebrow}</p>}
      {v.body}
    </Shell>
  );
}
