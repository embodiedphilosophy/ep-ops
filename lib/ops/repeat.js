// Repeating tasks (Jake, 18 Dec 2026). A task that repeats carries [repeat:<how>:<series>] in its description, like the other
// task tags ([ep:…], [blocked:…]). When one is ticked off, the next one in the series is made (lib/ops/taskdb.js completeTask),
// due on the next date after today, so a late weekly task doesn't leave a pile of missed ones behind it.
// A series with an end date ([repeat:<how>:<series>:<until>], Jake 18 Dec 2026: "every week between certain dates") is made whole
// when it is added, one task per date (datesBetween), so each one is there to be seen, reminded about and ticked off on its own.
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

const TAG = /\[repeat:([a-z]+):([a-z0-9]+)(?::(\d{4}-\d{2}-\d{2}))?\]/;
export const repeatOf = desc => {
  const m = String(desc || '').match(TAG);
  return m && REPEATS[m[1]] ? { how: m[1], series: m[2], ...(m[3] ? { until: m[3] } : {}) } : null;
};
// Without the end date: the series tag every task of the series shares (for finding the others)
export const seriesTag = (how, series) => `[repeat:${how}:${series}`;
export const repeatTag = (how, series, until = '') => `[repeat:${how}:${series}${until ? `:${until}` : ''}]`;
export const withRepeat = (desc, how, series, until = '') => REPEATS[how] ? `${String(desc || '').trim()}${desc ? '\n' : ''}${repeatTag(how, series, until)}` : String(desc || '');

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

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// The next due date after `due` that is after `today` (both YYYY-MM-DD); '' once it would pass `until`
export function nextDue(due, how, today, until = '') {
  if (!REPEATS[how] || !DAY.test(String(due || ''))) return '';
  const anchor = parse(due).getUTCDate();
  let d = step(parse(due), how, anchor);
  for (let i = 0; i < 2000 && fmt(d) <= today; i++) d = step(d, how, anchor);
  return until && fmt(d) > until ? '' : fmt(d);
}

// Every date of a series from `first` to `until` (both kept when they fall on the pattern), at most `max`.
// [] when the dates don't make sense (no pattern, until before first).
export const MAX_IN_SERIES = 104;
export function datesBetween(first, how, until, max = MAX_IN_SERIES) {
  if (!REPEATS[how] || !DAY.test(String(first || '')) || !DAY.test(String(until || '')) || until < first) return [];
  const anchor = parse(first).getUTCDate(), out = [];
  for (let d = parse(first); fmt(d) <= until && out.length <= max; d = step(d, how, anchor)) out.push(fmt(d));
  return out; // max + 1 entries means "too many": the caller refuses it
}
