// Programs and their parts. A program is the whole thing people sign up for (Meditation Pass for the year, Wisdom School, The Many Faces of Kālī);
// a part is one run, month, lecture or launch inside it, with its own dates, sessions and teachers. A part says which program it belongs to
// (part_of on its Course Library entry) and shares that program's Foundation, Mood board and Words. A program can hold no sessions of its own
// (container: true on its entry). Nothing here touches the Master Schedule. Pure helpers.
import { slugify } from './library';

export const keyOf = s => String(s || '').trim().toLowerCase();
export const containerSlug = name => slugify(String(name || '').trim()) || '';

// Why a program can't be made a part of another, or '' when it can. Two levels only: a part can't hold parts.
export function partProblem({ child, parent, offerings }) {
  const c = keyOf(child), p = keyOf(parent);
  if (!p) return '';
  if (c === p) return 'A program can’t be a part of itself.';
  const entry = k => offerings.find(o => keyOf(o.series) === k || keyOf(o.offering_id) === k);
  if (!entry(p)) return 'That program isn’t set up yet.';
  if (keyOf(entry(p).part_of)) return `${entry(p).title || 'That program'} is itself a part of something, so it can’t hold parts.`;
  if (offerings.some(o => keyOf(o.part_of) === c)) return 'This program already holds parts, so it can’t become a part itself.';
  return '';
}

// How a program's parts add up on the front page: a stage is done only when every part has it done, under way when any has begun
export const rollup = lists => Array.from({ length: 8 }, (_, i) => (lists.length && lists.every(l => l[i] === 'd') ? 'd' : lists.some(l => l[i]) ? 'h' : ''));

// rows: the front page's rows, each with series (its key), partOf, title, href, stages, next, launch, date, shape. offerings: the Course Library entries.
// Returns the top-level rows; each program that holds parts carries them in `parts`. Programs with no sessions of their own (containers) get a row too.
export function nest({ rows, offerings }) {
  const entry = k => offerings.find(o => keyOf(o.series) === k || keyOf(o.offering_id) === k);
  const top = [], kids = new Map();
  for (const r of rows) {
    const p = keyOf(r.partOf);
    if (p && p !== keyOf(r.series) && entry(p)) kids.set(p, [...(kids.get(p) || []), r]); else top.push(r);
  }
  const out = top.map(r => (kids.has(keyOf(r.series)) ? { ...r, parts: kids.get(keyOf(r.series)) } : r));
  const made = new Set(out.map(r => keyOf(r.series)));
  const add = k => {
    const o = entry(k), parts = kids.get(k) || [];
    if (!o || made.has(k)) return;
    made.add(k);
    const dates = parts.map(x => x.date).filter(Boolean).sort(), launches = parts.map(x => x.launch).filter(Boolean).sort();
    out.push({ key: o.series || o.offering_id, series: o.series || o.offering_id, title: o.title || k, href: `/ops/programs/${encodeURIComponent(o.series || o.offering_id)}`, container: true, parts,
      sub: `${parts.length} part${parts.length === 1 ? '' : 's'}`, shape: '', by: '', stages: rollup(parts.map(x => x.stages)), next: parts.find(x => x.next)?.next || '', launch: launches[0] || '', date: dates[0] || '' });
  };
  for (const k of kids.keys()) add(k);
  for (const o of offerings) if (o.container) add(keyOf(o.series || o.offering_id));
  return out;
}
