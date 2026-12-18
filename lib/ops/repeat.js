// Repeating tasks (Jake, 18 Dec 2026). A task that repeats carries [repeat:<how>:<series>] in its description, like the other
// task tags ([ep:…], [blocked:…]). When one is ticked off, the next one in the series is made (lib/ops/taskdb.js completeTask),
// due on the next date after today, so a late weekly task doesn't leave a pile of missed ones behind it.
// Pure: no reads or writes here (scripts/ops-test/repeat.mjs checks the rules).

export const REPEATS = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  fortnightly: 'Every two weeks',
  monthly: 'Every month',
};

// How the task list says it, after the due date
export const REPEAT_SHORT = {
  daily: 'Repeats daily', weekdays: 'Repeats on weekdays', weekly: 'Repeats weekly', fortnightly: 'Repeats every two weeks', monthly: 'Repeats monthly',
};

const TAG = /\[repeat:([a-z]+):([a-z0-9]+)\]/;
export const repeatOf = desc => {
  const m = String(desc || '').match(TAG);
  return m && REPEATS[m[1]] ? { how: m[1], series: m[2] } : null;
};
export const repeatTag = (how, series) => `[repeat:${how}:${series}]`;
export const withRepeat = (desc, how, series) => REPEATS[how] ? `${String(desc || '').trim()}${desc ? '\n' : ''}${repeatTag(how, series)}` : String(desc || '');

const parse = d => { const [y, m, day] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, day)); };
const fmt = d => d.toISOString().slice(0, 10);

// One step on from a date. Monthly keeps the day of the month from the first date (anchor), the last day in shorter months.
function step(d, how, anchor) {
  const n = new Date(d);
  if (how === 'daily') n.setUTCDate(n.getUTCDate() + 1);
  else if (how === 'weekdays') { do n.setUTCDate(n.getUTCDate() + 1); while ([0, 6].includes(n.getUTCDay())); }
  else if (how === 'weekly') n.setUTCDate(n.getUTCDate() + 7);
  else if (how === 'fortnightly') n.setUTCDate(n.getUTCDate() + 14);
  else if (how === 'monthly') {
    const y = n.getUTCFullYear(), m = n.getUTCMonth() + 1;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(anchor, last)));
  }
  return n;
}

// The next due date after `due` that is after `today` (both YYYY-MM-DD)
export function nextDue(due, how, today) {
  if (!REPEATS[how] || !/^\d{4}-\d{2}-\d{2}$/.test(String(due || ''))) return '';
  const anchor = parse(due).getUTCDate();
  let d = step(parse(due), how, anchor);
  for (let i = 0; i < 2000 && fmt(d) <= today; i++) d = step(d, how, anchor);
  return fmt(d);
}
