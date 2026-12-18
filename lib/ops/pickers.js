import { todayET } from '../events';
import { addDays } from './tasks';
import { programsOf, kindList } from './taskgroups';

const short = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// Events in the next `weeks` as { id, label } for the "+ Task" event picker (cancelled ones left out)
const upcoming = (cal, weeks) => {
  const from = addDays(todayET(), -7), to = addDays(todayET(), weeks * 7);
  return cal.filter(e => e.id && e.date >= from && e.date <= to && !/cancel/i.test(e.status || '')).sort((a, b) => a.date.localeCompare(b.date));
};
export function eventOptions(cal, weeks = 10) {
  return upcoming(cal, weeks).map(e => ({ id: e.id, label: `${short(e.date)} · ${e.title}`, date: e.date, track: String(e.track || '').toUpperCase(), teachers: teachersOf(e) }));
}

// The same, grouped for Tasks & Workflows (lib/ops/taskgroups.js): by kind (`group`, the kind's name), then each program of several
// sessions as a whole (id prog:<series>, `whole`) followed by its sessions (`inProgram`). assign: Task Groups; names: Workflow Names.
export function groupedEventOptions(cal, { assign = {}, names = {}, weeks = 10 } = {}) {
  const progs = programsOf(upcoming(cal, weeks), assign);
  const out = [];
  for (const k of kindList(cal, names)) {
    for (const p of progs.filter(x => x.kind === k.key)) {
      const many = p.series && p.sessions.length > 1;
      if (many) out.push({ id: `prog:${p.series}`, label: `${p.name}: the whole program (${p.sessions.length} sessions)`, date: p.first, track: k.key, group: k.name, whole: true,
        teachers: [...new Set(p.sessions.flatMap(teachersOf))] });
      for (const e of p.sessions) out.push({ id: e.id, label: `${many ? '\u2003' : ''}${short(e.date)} · ${e.title}`, date: e.date, track: String(e.track || '').toUpperCase(), group: k.name, inProgram: many, teachers: teachersOf(e) });
    }
  }
  return out;
}

// The teachers and course hosts named on a session (Teachers & Hosts, Course Host), for giving a task to one of them
const nameList = s => String(s || '').split(/,|&|\band\b|;/i).map(x => x.trim()).filter(Boolean);
export function teachersOf(ev) {
  const out = [];
  for (const n of [...nameList(ev.teachers), ...nameList(ev.course_host)]) if (!out.some(x => x.toLowerCase() === n.toLowerCase())) out.push(n);
  return out;
}
// Staff names (not teachers) for owner pickers
export const staffNames = team => team.filter(m => String(m.type).toLowerCase() !== 'teacher').map(m => m.name);
