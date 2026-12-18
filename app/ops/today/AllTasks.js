// Today › All tasks (Dec 2026: the Tasks page became a tab of Today, so there is one place for what you do): every task in one list,
// yours by default, everyone's for directors, by person or by event, with the same row actions. This week's slice stays Today's own tab.
// Shown at /ops/tasks (Programming › Tasks & Workflows › All tasks, today/TasksView.js); /ops?view=tasks redirects there.
import { listTasks } from '@/lib/ops/taskstore';
import { loadCalendar } from '@/lib/calendar';
import { loadTeam, dedupe, needsOwner, visibleTo, groupByEvent, bucket } from '@/lib/ops/tasks';
import { todayET } from '@/lib/events';
import { groupedEventOptions, staffNames } from '@/lib/ops/pickers';
import TaskList from '../TaskList';
import AddTask, { EventOptions } from '../AddTask';
import { NewKind, ProgramMover } from './TaskGroups';
import TaskFilters from './TaskFilters';
import { withOrigins } from '@/lib/ops/taskoriginread';
import { canEditEvents, isStaff } from '@/lib/ops/nav';
import { addDays } from '@/lib/ops/tasks';
import { readAssign, programsOf, taskKind, kindList, progOf } from '@/lib/ops/taskgroups';
import { nameOf } from '@/lib/ops/workflows';
import { customNames } from '@/lib/ops/workflownames';

const short = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const VIEWS = [['open', 'Open'], ['late', 'Late'], ['blocked', 'Blocked'], ['unowned', 'No owner'], ['done', 'Done']];

// Every task in one list: yours by default, everyone's for directors. Today shows only this week;
// this is the whole list, by person or by event, with the same row actions.
// Dec 18 2026: laid out like Workflows, the kinds of program down the left (with how many tasks each has in the view picked) and the
// tasks on the right; ?kind=<track> (or `none` for tasks not tied to a session) narrows the list to one kind. Kinds can be added, and
// programs moved between them, for tasks only (lib/ops/taskgroups.js); a task can be for a whole program (?event=prog:<series>) or one session.
export async function allTasks(user, sp = {}) {
  const [team, cal, custom, assign] = await Promise.all([loadTeam().catch(() => []), loadCalendar().catch(() => []), customNames(), readAssign()]);
  let all = [], error = '';
  try { all = await withOrigins(dedupe(await listTasks()), cal); } catch (e) { error = e.message; }
  const today = todayET();
  const names = staffNames(team);
  const who = user.director ? (sp?.who ?? 'all') : user.name;
  const person = team.find(m => m.name === who);
  let tasks = !user.director ? visibleTo(user, all)
    : who === 'all' ? all
    : visibleTo({ ...person, name: who, roles: person?.roles || [], director: false }, all);
  // One session's tasks, or a whole program's: its own tasks and every session's
  const progSeries = String(sp?.event || '').startsWith('prog:') ? sp.event.slice(5) : '';
  if (progSeries) {
    const ids = new Set(cal.filter(e => e.series === progSeries).map(e => e.id));
    tasks = tasks.filter(t => progOf(t.description) === progSeries || ids.has((String(t.description || '').match(/\[ep:([^:\]]+):/) || [])[1]));
  } else if (sp?.event) tasks = tasks.filter(t => (t.description || '').includes(`[ep:${sp.event}:`));

  // The kind of program each task belongs to: its program's or session's kind (lib/ops/taskgroups.js), or none
  const byId = Object.fromEntries(cal.map(e => [e.id, e]));
  const bySeries = {};
  for (const e of cal) if (e.series && !bySeries[e.series]) bySeries[e.series] = e;
  const kindOf = t => taskKind(t, { byId, bySeries, assign });
  const kind = String(sp?.kind || '');
  const pickKind = list => kind ? list.filter(t => kindOf(t) === kind) : list;

  const open = tasks.filter(t => !t.completed);
  // The chips count the kind picked on the left
  const openK = pickKind(open);
  const counts = {
    open: openK.filter(t => !needsOwner(t)).length,
    late: openK.filter(t => t.due && t.due < today && !needsOwner(t)).length,
    blocked: openK.filter(t => t.blockedOn).length,
    unowned: openK.filter(needsOwner).length,
    done: pickKind(tasks.filter(t => t.completed)).length,
  };
  const view = VIEWS.some(([k]) => k === sp?.show) ? sp.show : 'open';
  const byDue = (a, b) => (a.due || '9').localeCompare(b.due || '9');
  const inView = view === 'done' ? bucket(tasks).done
    : view === 'unowned' ? open.filter(needsOwner).sort(byDue)
    : view === 'late' ? open.filter(t => t.due && t.due < today && !needsOwner(t)).sort(byDue)
    : view === 'blocked' ? open.filter(t => t.blockedOn).sort(byDue)
    : open.filter(t => !needsOwner(t)).sort(byDue);
  const shown = pickKind(inView);
  // The left-hand list: every kind with a task in this view, busiest first, then the tasks with no session
  const perKind = {};
  for (const t of inView) perKind[kindOf(t)] = (perKind[kindOf(t)] || 0) + 1;
  // Programs coming up (the next six months), each in its kind; a kind shows on the left when it has tasks or programs, or was added here
  const today0 = addDays(today, -7), until = addDays(today, 182);
  const progs = programsOf(cal.filter(e => e.date >= today0 && e.date <= until && !/cancel/i.test(e.status || '')), assign);
  const allKinds = kindList(cal, custom);
  const kinds = allKinds.filter(k => perKind[k.key] || k.added || k.key === kind || progs.some(p => p.kind === k.key))
    .map(k => ({ key: k.key, name: k.name, n: perKind[k.key] || 0 }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  for (const [k, n] of Object.entries(perKind)) if (k !== 'none' && !kinds.some(x => x.key === k)) kinds.push({ key: k, name: nameOf(k, {}, custom), n });
  const dates = p => p.first === p.last ? short(p.first) : `${short(p.first)} – ${short(p.last)}`;
  const progRow = p => ({ key: p.key, name: p.name, dates: dates(p), sessions: p.sessions.length, track: String(p.sessions[0].track || '').toUpperCase(),
    kindName: allKinds.find(k => k.key === p.kind)?.name || p.kind });
  const kindName = kind === 'none' ? 'Not tied to a session' : allKinds.find(k => k.key === kind)?.name || nameOf(kind, {}, custom);

  const roleNames = {};
  for (const m of team) for (const r of m.roles) (roleNames[r] ||= []).push(m.name);
  const qs = extra => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ who: user.director ? sp?.who : '', event: sp?.event, kind, show: view, ...extra })) if (v) p.set(k, v);
    return `/ops/tasks?${p}`;
  };
  // Open work grouped by event (like Today); finished and triage views stay one flat list
  const groups = ['open', 'late', 'blocked'].includes(view) ? groupByEvent(shown, cal) : [{ key: 'all', title: '', tasks: shown }];
  const events = groupedEventOptions(cal, { assign, names: custom });
  // The bar over the list: which tasks (Open, Late…) as tabs with + Task beside them; under it, whose and which program as two
  // dropdowns that apply at once (Dec 18 2026: replaced the Person / Event / Show form and the wrapping pill row)
  const toolbar = (<div className="tq-bar">
    <div className="tq-top">
      <nav className="tq-status" aria-label="Which tasks">
        {VIEWS.filter(([k]) => k !== 'unowned' || user.director).map(([k, l]) => (
          <a key={k} href={qs({ show: k })} aria-current={k === view ? 'page' : undefined}>{l}{counts[k] && k !== 'done' ? <span className="n">{counts[k]}</span> : null}</a>
        ))}
      </nav>
      <AddTask team={names} me={user.name} events={events} event={sp?.event || ''} workflows={canEditEvents(user)} />
    </div>
    <TaskFilters people={user.director ? names : []} who={who} events={events} event={sp?.event || ''} base={qs({})} />
  </div>);

  // Kinds with tasks in this view (and the one picked) stay in the list; the rest fold under "Other kinds", still there to pick
  const kindLink = k => <a key={k.key} href={qs({ kind: k.key })} aria-current={kind === k.key ? 'page' : undefined}><span className="n">{k.name}</span><span className="m">{k.n || ''}</span></a>;
  const busy = kinds.filter(k => k.n || k.key === kind), quiet = kinds.filter(k => !k.n && k.key !== kind);
  const rail = (
    <nav className="wf-kinds" aria-label="Kinds of program">
      <span className="wf-group">By kind of program</span>
      <a href={qs({ kind: '' })} aria-current={!kind ? 'page' : undefined}><span className="n">All kinds</span><span className="m">{inView.length}</span></a>
      {busy.map(kindLink)}
      {perKind.none > 0 && <a href={qs({ kind: 'none' })} aria-current={kind === 'none' ? 'page' : undefined}><span className="n">Not tied to a session</span><span className="m">{perKind.none}</span></a>}
      {quiet.length > 0 && (
        <details className="wf-more">
          <summary>Other kinds <span className="m">{quiet.length}</span></summary>
          {quiet.map(kindLink)}
        </details>
      )}
      {canEditEvents(user) && <NewKind base={qs({ kind: '' })} />}
    </nav>
  );
  const body = (<div className="wf">
    {rail}
    <div className="wf-steps">
      {toolbar}
      {kind && kind !== 'none' && <ProgramMover kind={kind} kindName={kindName} edit={canEditEvents(user)} added={!!allKinds.find(k => k.key === kind)?.added} base={qs({ kind: '' })} kinds={allKinds.map(k => ({ key: k.key, name: k.name }))}
        here={progs.filter(p => p.kind === kind).map(progRow)} others={progs.filter(p => p.kind !== kind).map(progRow)} />}
      {error && <p className="ops-note">Couldn’t load tasks right now ({error}).</p>}
      {view === 'unowned' && shown.length > 0 && <p className="ops-meta">Assign each one here. “Name the teacher” tasks close themselves once a teacher is named in Programming (Edit details, or the program’s “For every session”).</p>}
      {shown.length === 0 ? <p className="ops-empty">{view === 'done' ? 'Nothing finished recently.' : view === 'open' ? 'No open tasks here.' : 'None.'}</p> : groups.map(g => (
        <div className="ops-group" key={g.key || 'other'}>
          {g.title && <h3>{g.title} <span>{g.date ? `· ${short(g.date)} ` : ''}— {g.tasks.length}</span></h3>}
          <TaskList tasks={g.tasks} showWho={user.director} team={names} roleNames={roleNames} short={!!g.key && g.key !== 'all'} canDelete={isStaff(user)} events={isStaff(user) ? events : []} workflows={canEditEvents(user)} kinds={allKinds.map(k => ({ key: k.key, name: k.name }))}
            assign={view === 'unowned' ? (user.director && 'triage') : view !== 'done'} done={view === 'done'} empty="" />
        </div>
      ))}
    </div>
  </div>);
  return { body };
}
