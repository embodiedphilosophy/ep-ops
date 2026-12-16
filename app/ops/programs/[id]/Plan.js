// Program Design › Plan (EP Ops 2, boards 36 and 37): the settings, then a timeline of the program's tasks with one lane per owner.
// Drawn from the program's tasks (template tasks from the Start date, the launch's task steps from the Launch date) and the saved plan.
import PlanEditor from './PlanEditor';
import { timeline, workStarts } from '@/lib/ops/plan';

const day = (d, year) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
// "14 Dec", "21", "28", "4 Jan": the month shows on the first week and when it changes
const weekLabels = ws => ws.map((d, i) => { const x = new Date(`${d}T12:00:00Z`), m = x.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  return !i || m !== new Date(`${ws[i - 1]}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) ? `${x.getUTCDate()} ${m}` : String(x.getUTCDate()); });
const lane = l => String(l || '').replace(/\s*\(unassigned\)/i, '') || 'Someone';
const plain = n => String(n).replace(/\s+—\s+.*$/, '');

// tasks: [{ name, due, completed, labels }]; people: the teachers' names for the lane titles
export function Plan({ series, plan, tasks, today, editable, teachers }) {
  const rows = tasks.filter(t => t.due).map(t => ({ owner: lane(t.labels?.[0]), name: plain(t.name), due: t.due, done: !!t.completed }));
  const tl = timeline({ tasks: rows, today, launch: plan.launch, start: plan.start, window: plan.window });
  return (
    <>
      <section className="pg-card pd-plan" id="plan" aria-label="Plan">
        <div className="pg-card-head"><h2>Plan</h2></div>
        <div className="pd-plan-set">
          <span>Start date <b>{day(plan.start, true)}</b></span>
          <span>Launch date <b>{day(plan.launch, true)}</b>{!plan.launchSaved && <span className="sub"> · two weeks before the start, until chosen</span>}</span>
          <span>Planning window <b>{plan.window ? `${plan.window} month${plan.window === 1 ? '' : 's'}` : 'not chosen'}</b>{plan.window ? <span className="sub"> (work began {day(workStarts(plan.launch, plan.window))})</span> : null}</span>
          {teachers && <span>Who’s teaching <b>{teachers}</b></span>}
          {editable && <PlanEditor series={series} start={plan.start} launch={plan.launch} launchSaved={plan.launchSaved} window={plan.window} />}
        </div>
        {tl.lanes.length === 0 ? <p className="ops-empty">No tasks yet. The daily job makes them about four weeks ahead.</p> : (
          <div className="pd-gantt-wrap"><div className="pd-gantt" style={{ width: 250 + tl.width }}>
            <div className="pd-weeks"><div className="pd-lab" />{weekLabels(tl.weeks).map((w, i) => <div key={i} className="pd-wk">{w}</div>)}</div>
            {tl.lanes.map(l => (
              <div key={l.owner}>
                <div className="pd-owner">{l.owner}</div>
                {l.rows.map((r, i) => (
                  <div key={i} className="pd-row"><div className="pd-lab" title={r.name}>{r.name}</div>
                    <div className="pd-track" style={{ width: tl.width }}><span className={`pd-bar-task ${r.state}`} style={{ left: r.left, width: r.width }} /></div></div>))}
              </div>))}
            <span className="pd-line today" style={{ left: 250 + tl.lines.today }}><i>Today</i></span>
            <span className="pd-line launch" style={{ left: 250 + tl.lines.launch }}><i>Launch</i></span>
            <span className="pd-line first" style={{ left: 250 + tl.lines.start }}><i>First session</i></span>
          </div></div>)}
        <div className="pd-key"><span><i className="done" /> Done</span><span><i className="late" /> Late</span><span><i className="soon" /> Coming up</span></div>
      </section>
      <div className="pd-notes">
        <section className="pg-card"><b>Where the tasks come from</b><br />The task templates in Settings › Templates, with the same assign-to names and days counted from the start date. A template can be kept to some planning windows with its Windows column. The launch’s task steps count from the launch date. The daily job makes them all, as today, and they show in Today and in this program’s Tasks.</section>
        <section className="pg-card"><b>When the launch date moves</b><br />The launch’s open tasks move by the same amount; done tasks stay done. If a move leaves a task less than 3 days away, Ops lists those before you confirm. Emails and posts already set up in Campaigns keep their dates until you move them there.</section>
      </div>
    </>);
}
