import { planWeek } from '@/lib/ops/facultyplan';

// Today › Faculty planning this week: the active plan's few steps (send, nudge, place, next group…), each with why now and where to do it.
// Shows nothing when there is no plan or nothing is waiting.
export default async function PlanWeek() {
  const w = await planWeek();
  if (!w?.steps?.length) return null;
  return (
    <section className="td-panel" id="faculty-planning" aria-label="Faculty planning this week">
      <h2>Faculty planning <span>{w.steps.length}</span></h2>
      <p className="fp-desc">{w.plan.name}</p>
      <ol className="fp-steps">{w.steps.map(s => (
        <li key={s.key} className={s.risk ? 'risk' : ''}><div><b>{s.what}</b><p><span>Why now:</span> {s.why}</p></div><a className="sf-btn" href={s.href}>Open</a></li>))}</ol>
    </section>);
}
