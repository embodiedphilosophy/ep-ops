import { todayET } from '../events';
import { addDays } from './tasks';

const short = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// Events in the next `weeks` as { id, label } for the "+ Task" event picker (cancelled ones left out)
export function eventOptions(cal, weeks = 10) {
  const from = addDays(todayET(), -7), to = addDays(todayET(), weeks * 7);
  return cal.filter(e => e.id && e.date >= from && e.date <= to && !/cancel/i.test(e.status || ''))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(e => ({ id: e.id, label: `${short(e.date)} · ${e.title}`, date: e.date, track: String(e.track || '').toUpperCase(), teachers: teachersOf(e) }));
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
