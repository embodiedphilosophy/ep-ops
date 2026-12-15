// Teachers › People: the few things about teachers that need a person, each counted the way its own page counts it, so the line on People
// and the page it opens always agree. Bios waiting: the Review queue's rule (a profile sent in, status "submitted"). Names to match: Match
// names' rule (matchNames). No teacher email: Teacher reminders' rule (recipientsFor on the rows the daily job reads, next three weeks).
import { loadTeam } from '../calendar';
import { reminderRows } from '../events';
import { recipientsFor } from './teacherreminder';
import { emailBook } from './teacheremails';
import { matchNames } from './teacherstatus';

const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export async function peopleChecks(cal, profiles, today) {
  const [rows, team, find] = await Promise.all([reminderRows().catch(() => []), loadTeam().catch(() => []), emailBook().catch(() => null)]);
  const byEmail = Object.fromEntries(team.filter(t => t.email).map(t => [t.email.trim(), t])), to = add(today, 21);
  const noEmail = (rows || []).filter(ev => ev.date >= today && ev.date <= to && !/cancel/i.test(String(ev.status || '')) && recipientsFor(ev, byEmail, find).size === 0).length;
  return { bios: profiles.filter(p => p.status === 'submitted').length, names: matchNames(cal, profiles, today).length, noEmail };
}
