// Program Design: the Plan (EP Ops 2, boards 36 and 37). Three dashboard-only Event Details columns, kept on every row of a
// program like Program Name: Start Date (the first session), Launch Date (the day enrolment opens and promotion starts) and
// Plan Window (1, 3, 6 or 12 months). Task templates count from the Start date; a launch's Playbook steps count from the
// Launch date. Pure functions only; saving is in app/api/ops/program/route.js.

export const PLAN_COLS = ['Start Date', 'Launch Date', 'Plan Window'];
export const WINDOWS = [1, 3, 6, 12];
export const LEAD_DAYS = 14; // the Launch date starts two weeks before the Start date unless someone chooses another

export const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
export function addMonths(d, n) {
  const [y, m, day] = d.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1, 12));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0, 12)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
}
export const defaultLaunch = start => addDays(start, -LEAD_DAYS);

// Work starts one window before the launch ("work began Tue 15 Dec" for a 3-month plan launching 15 Mar)
export const workStarts = (launch, window) => addMonths(launch, -window);
export const weeksToLaunch = (launch, window) => Math.round(daysBetween(workStarts(launch, window), launch) / 7);

// A template row's Windows column: "1, 3" = those windows; blank = every window (and programs that have no window)
export function windowOk(tpl, window) {
  const w = String(tpl?.windows ?? '').split(/[\s,;]+/).map(Number).filter(Boolean);
  return !w.length || (WINDOWS.includes(Number(window)) && w.includes(Number(window)));
}

// The program's plan from its sessions (calendar events): the first session is the Start date; Launch and Window as saved.
export function planOf(events) {
  const live = events.filter(e => e.date).sort((a, b) => a.date.localeCompare(b.date));
  if (!live.length) return null;
  const start = live[0].date, saved = live.find(e => e.launch_date)?.launch_date || '';
  const w = Number(live.find(e => e.plan_window)?.plan_window) || 0;
  return { start, launch: saved || defaultLaunch(start), launchSaved: !!saved, window: WINDOWS.includes(w) ? w : 0 };
}

// Moving the Launch date: open launch tasks move by the same number of days; those due less than 3 days from today are listed first.
export function moveLaunchTasks(tasks, shift, today) {
  const open = tasks.filter(t => !t.completed && t.due);
  const moved = open.map(t => ({ id: t.id, name: t.name, from: t.due, to: addDays(t.due, shift) }));
  return { moved, near: moved.filter(m => daysBetween(today, m.to) < 3) };
}

// The timeline (board 37): one lane per owner, a bar per task. Each bar ends on its due date and runs two weeks back.
// tasks: [{ owner, name, due, done }] → { weeks: [monday dates], lanes: [{ owner, rows: [{ name, from, to, state }] }], lines }
export const DAY = 34 / 7; // px per day (a week is 34px)
export function timeline({ tasks, today, launch, start, window }) {
  const monday = d => addDays(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  const begin = monday([workStarts(launch, window || 3), today, ...tasks.map(t => addDays(t.due, -13))].sort()[0]);
  const end = [start, launch, ...tasks.map(t => t.due)].sort().at(-1);
  const weeks = [];
  for (let d = begin; d <= end; d = addDays(d, 7)) weeks.push(d);
  const at = d => Math.max(0, Math.round(daysBetween(begin, d) * DAY));
  const by = new Map();
  for (const t of [...tasks].sort((a, b) => a.due.localeCompare(b.due))) {
    const from = at(addDays(t.due, -13)), to = at(t.due) + Math.round(DAY);
    (by.get(t.owner) || by.set(t.owner, []).get(t.owner)).push({ name: t.name, left: from, width: Math.max(30, to - from), state: t.done ? 'done' : t.due < today ? 'late' : 'soon' });
  }
  return { weeks, width: weeks.length * 34, lanes: [...by].map(([owner, rows]) => ({ owner, rows })), lines: { today: at(today), launch: at(launch), start: at(start) } };
}
