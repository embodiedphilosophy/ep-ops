// Season Readings ↔ a program's sessions. The Sādhana School page (ep-website lib/school/readings.js) puts week N's
// topic and readings on the program's Nth session by date. So when two sessions swap teachers in Ops, the topic and
// readings have to move with them, or students read for the wrong session (2 Dec 2026: Mary and Jacob swapped weeks
// 6 and 7, and the page kept Mary's theme session on Jacob's date).
//
// A program's readings season is its series without the school prefix: series "sadhana-fall-2026" → season "fall-2026".
// Moving a topic rewrites only the "session" number of that week's rows (the session row and every reading under it).
import { readRange, writeCells } from '../google';
import { logSettingChange } from './store';

export const TAB = 'Season Readings';
const SHEET = () => process.env.CALENDAR_SHEET_ID;
const s = v => String(v ?? '').trim();
export const seasonOf = series => s(series).replace(/^(sadhana|ss)-/i, '');

// → null when the program has no readings, else { season, weeks: [{ n, title, focus, rows: [sheet row numbers] }], col }
export async function readingWeeks(series) {
  const season = seasonOf(series);
  if (!season || !SHEET()) return null;
  const vals = await readRange(SHEET(), `'${TAB}'!A1:Z2000`, { fresh: true });
  const head = (vals[0] || []).map(h => s(h).toLowerCase());
  const c = k => head.indexOf(k);
  if (c('season') < 0 || c('session') < 0 || c('kind') < 0) return null;
  const weeks = new Map();
  vals.slice(1).forEach((r, i) => {
    if (s(r[c('season')]) !== season) return;
    const n = Number(s(r[c('session')]));
    if (!Number.isInteger(n) || n < 1) return; // the season-wide rows (intro, what you'll need, footer) stay put
    const w = weeks.get(n) || weeks.set(n, { n, title: '', focus: '', rows: [] }).get(n);
    w.rows.push(i + 2);
    if (s(r[c('kind')]).toLowerCase() === 'session') Object.assign(w, { title: s(r[c('title')]), focus: s(r[c('detail')]) });
  });
  if (!weeks.size) return null;
  return { season, weeks: [...weeks.values()].sort((a, b) => a.n - b.n), col: String.fromCharCode(65 + c('session')) };
}

// order: for session 1, 2, 3 … (by date) the week number whose topic and readings it should now carry, e.g. [1,2,3,4,5,7,6,8].
// before: the week titles in session order as the editor showed them, so two people moving weeks at once don't overwrite each other.
export async function moveWeeks(series, order, before, who) {
  const plan = await readingWeeks(series);
  if (!plan) throw new Error('This program has no readings on the Season Readings tab');
  const now = plan.weeks.map(w => w.n); // already sorted
  if (JSON.stringify((before || []).map(s)) !== JSON.stringify(plan.weeks.map(w => w.title))) throw new Error('The readings changed since you opened them. Reload and try again.');
  const want = order.map(Number);
  if (want.length !== now.length || JSON.stringify([...want].sort((a, b) => a - b)) !== JSON.stringify(now)) throw new Error('Each week’s readings must go on exactly one session');
  // Session position p (1-based) carries week want[p-1]: that week's rows get the number p
  const cells = [], moved = [];
  want.forEach((wk, i) => {
    const p = now[i]; // positions are the week numbers in order (1…N)
    if (wk === p) return;
    const w = plan.weeks.find(x => x.n === wk);
    for (const row of w.rows) cells.push({ range: `'${TAB}'!${plan.col}${row}`, value: String(p) });
    moved.push(`“${w.title || `Week ${wk}`}” → session ${p}`);
  });
  if (!cells.length) return [];
  await writeCells(SHEET(), cells);
  await logSettingChange(who, TAB, plan.season, 'session order', now.join(','), want.join(',')).catch(() => {});
  return moved;
}
