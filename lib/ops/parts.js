// Programs and their parts. A program is the whole thing people sign up for (Meditation Pass for the year, Wisdom School, The Many Faces of Kālī);
// a part is one run, month, lecture or launch inside it, with its own dates, sessions and teachers. A part says which program it belongs to
// (part_of on its Course Library entry) and shares that program's Foundation, Mood board and Words. A program can hold no sessions of its own
// (container: true on its entry). Nothing here touches the Master Schedule. Pure helpers.
import { slugify } from './library';

export const keyOf = s => String(s || '').trim().toLowerCase();
export const containerSlug = name => slugify(String(name || '').trim()) || '';

// The key a row is filed under. A program's key is its Series. A weekly track (Meditation Mondays) has no Series: Program Design shows it
// one row per month (MM-2027-01), and that month's key is used instead, so a month can be a part of the Meditation Pass like anything else.
export const partKey = r => r?.program || (/^[A-Z]+-\d{4}-\d{2}$/.test(String(r?.key || '')) ? String(r.key).toLowerCase() : '');

export const MAX_DEPTH = 3; // a program, a part of it, a part of that

// Everything below a program, at any depth (keys, lower-cased)
export function below(key, offerings) {
  const out = new Set(), todo = [keyOf(key)];
  while (todo.length) {
    const k = todo.pop();
    for (const o of offerings) {
      const id = keyOf(o.series || o.offering_id);
      if (id && keyOf(o.part_of) === k && !out.has(id)) { out.add(id); todo.push(id); }
    }
  }
  return out;
}
// How many levels a program sits on: 1 on its own, 2 as a part, 3 as a part of a part
const levelOf = (key, offerings) => {
  let n = 1, k = keyOf(key);
  const seen = new Set();
  for (;;) {
    const o = offerings.find(x => keyOf(x.series) === k || keyOf(x.offering_id) === k), up = keyOf(o?.part_of);
    if (!up || seen.has(k)) return n;
    seen.add(k); k = up; n++;
  }
};
const depthBelow = (key, offerings) => {
  const kids = offerings.filter(o => keyOf(o.part_of) === keyOf(key));
  return kids.length ? 1 + Math.max(...kids.map(o => depthBelow(o.series || o.offering_id, offerings))) : 0;
};

// Why a program can't be made a part of another, or '' when it can. Programs nest up to three levels (Sādhana School, a cohort or term in it, a part of that).
export function partProblem({ child, parent, offerings }) {
  const c = keyOf(child), p = keyOf(parent);
  if (!p) return '';
  if (c === p) return 'A program can’t be a part of itself.';
  const entry = k => offerings.find(o => keyOf(o.series) === k || keyOf(o.offering_id) === k);
  if (!entry(p)) return 'That program isn’t set up yet.';
  if (below(c, offerings).has(p)) return `${entry(p).title || 'That program'} is already a part of this one, so this one can’t be a part of it.`;
  if (levelOf(p, offerings) + 1 + depthBelow(c, offerings) > MAX_DEPTH) return 'That would nest programs more than three deep. Take one level out first.';
  return '';
}

// How a program's parts add up on the front page: a stage is done only when every part has it done, under way when any has begun
export const rollup = lists => Array.from({ length: 8 }, (_, i) => (lists.length && lists.every(l => l[i] === 'd') ? 'd' : lists.some(l => l[i]) ? 'h' : ''));

// rows: the front page's rows, each with series (its key), partOf, title, href, stages, next, launch, date, shape. offerings: the Course Library entries.
// Returns the top-level rows; each program that holds parts carries them in `parts`, and those parts carry theirs. Programs with no sessions of their own (containers) get a row too.
export function nest({ rows, offerings, notes }) {
  const entry = k => offerings.find(o => keyOf(o.series) === k || keyOf(o.offering_id) === k);
  const own = new Map(rows.map(r => [keyOf(r.series), r]));
  const kidKeys = new Map(); // parent key -> child keys, from the entries so a container's container still lines up
  for (const o of offerings) {
    const id = keyOf(o.series || o.offering_id), p = keyOf(o.part_of);
    if (id && p && p !== id && entry(p)) kidKeys.set(p, [...(kidKeys.get(p) || []), id]);
  }
  const made = new Set();
  const build = k => {
    if (made.has(k)) return null;
    made.add(k);
    const r = own.get(k), o = entry(k);
    const parts = (kidKeys.get(k) || []).map(build).filter(Boolean);
    if (r) return parts.length ? { ...r, parts } : r;
    if (!o || !(o.container || parts.length)) return null;
    const dates = parts.map(x => x.date).filter(Boolean).sort(), launches = parts.map(x => x.launch).filter(Boolean).sort();
    return { key: o.series || o.offering_id, series: o.series || o.offering_id, title: o.title || k, href: `/ops/programs/${encodeURIComponent(o.series || o.offering_id)}`, container: true, parts, note: notes?.get(keyOf(o.series || o.offering_id)) || notes?.get(o.series || o.offering_id) || '',
      sub: `${parts.length} part${parts.length === 1 ? '' : 's'}`, shape: '', by: '', stages: rollup(parts.map(x => x.stages)), next: parts.find(x => x.next)?.next || '', launch: o.launch_date || launches[0] || '', date: dates[0] || '' };
  };
  const out = [];
  const isPart = k => { const o = entry(k); return !!(o && keyOf(o.part_of) && keyOf(o.part_of) !== k && entry(keyOf(o.part_of))); };
  for (const r of rows) {
    const k = keyOf(r.series);
    if (!k || !isPart(k)) out.push((k && build(k)) || r);
  }
  for (const o of offerings) { const k = keyOf(o.series || o.offering_id); if (k && !isPart(k)) { const x = build(k); if (x) out.push(x); } }
  return out;
}
