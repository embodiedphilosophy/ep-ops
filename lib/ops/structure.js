// Steps 2–3 · Structure, teachers & content: the modules of a program are its sessions on the Master Schedule (a title and a
// description each, when it opens, and the recording that goes in it). Pure helpers; the saves reuse the existing routes.
import { daysBetween } from './plan';
import { byWhen } from './when';

// "Opens" as the board shows it: the first at the start, the rest as days after it
export const opensText = (date, first) => (date === first ? 'Opens at the start' : `+${daysBetween(first, date)} days`);

// The modules in date order, as the screen needs them
// (date, then time of day: two sessions on one day keep their order by the clock)
export const modulesOf = events => [...events].filter(e => e.sched_id).sort(byWhen)
  .map((e, i) => ({ id: e.sched_id, n: i + 1, date: e.date, time: e.time || '', title: e.module_title || '', summary: e.summary || '', replay: e.replay_link || '', video: e.video_id || '', teachers: e.teachers || '' }));

// Who teaches which modules, and whether their bio and photo are already on file
export function teachersOf(modules, profiles) {
  const by = new Map();
  for (const m of modules) for (const n of String(m.teachers).split(',').map(x => x.trim()).filter(Boolean)) by.set(n, [...(by.get(n) || []), m.n]);
  const have = new Set(profiles.filter(p => p.bio && p.photo_url).map(p => String(p.name).trim().toLowerCase()));
  return [...by].map(([name, mods]) => ({ name, mods, ready: have.has(name.toLowerCase()) }));
}
export const modWord = mods => `Module${mods.length === 1 ? '' : 's'} ${mods.join(', ')}`;
