// The Plan's rules (lib/ops/plan.js), no network: default launch date, the window's start and weeks to launch, which task templates
// a planning window uses, moving a launch's open tasks (done ones stay) and listing any left under 3 days away, the timeline lanes.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/plan.mjs
import { defaultLaunch, workStarts, weeksToLaunch, windowOk, planOf, moveLaunchTasks, timeline, addDays } from '../../lib/ops/plan.js';
let bad = 0; const ck = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : ' ' + d}`); if (!ok) bad++; };
ck('launch defaults to two weeks before the start', defaultLaunch('2027-04-12') === '2027-03-29');
ck('a 3-month window began 3 months before launch', workStarts('2027-03-15', 3) === '2026-12-15');
ck('...and is 13 weeks to launch', weeksToLaunch('2027-03-15', 3) === 13);
ck('month ends are kept (31 May − 3 months)', workStarts('2027-05-31', 3) === '2027-02-28');
ck('a template with no windows is used by every program', windowOk({ windows: '' }, 3) && windowOk({}, 0) && windowOk({ windows: '' }, 0));
ck('a template kept to 3 and 6 runs for those only', windowOk({ windows: '3, 6' }, 3) && windowOk({ windows: '3,6' }, 6) && !windowOk({ windows: '3, 6' }, 1));
ck('a windowed template does not run for a program with no window', !windowOk({ windows: '3' }, 0));
const p = planOf([{ date: '2027-04-19', launch_date: '', plan_window: '' }, { date: '2027-04-12', launch_date: '2027-03-15', plan_window: '3' }]);
ck('the plan reads the first session, the saved launch and window', p.start === '2027-04-12' && p.launch === '2027-03-15' && p.launchSaved && p.window === 3, JSON.stringify(p));
ck('no saved launch: the default, marked not saved', (q => q.launch === '2027-03-29' && !q.launchSaved && q.window === 0)(planOf([{ date: '2027-04-12' }])));
const t = [{ id: 1, name: 'A', due: '2027-03-01', completed: false }, { id: 2, name: 'B', due: '2027-03-02', completed: true }, { id: 3, name: 'C', due: '2027-03-20' }];
const m = moveLaunchTasks(t, -7, '2027-02-26');
ck('open tasks move by the same days; done ones stay', m.moved.length === 2 && m.moved[0].to === '2027-02-22' && !m.moved.some(x => x.id === 2), JSON.stringify(m.moved));
ck('tasks left under 3 days away are listed', m.near.length === 1 && m.near[0].id === 1, JSON.stringify(m.near));
const tl = timeline({ tasks: [{ owner: 'Teacher', name: 'x', due: '2027-03-01', done: true }, { owner: 'Marketing', name: 'y', due: '2027-03-30', done: false }, { owner: 'Teacher', name: 'z', due: '2027-02-01', done: false }], today: '2027-02-15', launch: '2027-03-15', start: '2027-04-12', window: 3 });
ck('a lane per owner, bars done / late / coming up', tl.lanes.length === 2 && tl.lanes[0].rows.map(r => r.state).join() === 'late,done' && tl.lanes[1].rows[0].state === 'soon', JSON.stringify(tl.lanes));
ck('weeks start on a Monday and cover the first session', new Date(tl.weeks[0] + 'T12:00Z').getUTCDay() === 1 && addDays(tl.weeks.at(-1), 6) >= '2027-04-12');
ck('Today, Launch and First session fall in that order', tl.lines.today < tl.lines.launch && tl.lines.launch < tl.lines.start);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
