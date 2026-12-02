// Reminder emails follow the teachers. When a session's teachers change in Ops, its "Teacher/Host Emails"
// (the only addresses that get that session's reminders) is rebuilt from the names, so a swap in Ops can't leave
// the old teacher getting the reminder and the new one getting nothing (2 Dec 2026: Mary and Jacob swapped weeks).
//
// Where a name's email comes from, first match wins:
//   1. the Team tab (staff),  2. the Teachers tab (faculty profiles, by name or preferred name),
//   3. an earlier session on the calendar with exactly one teacher and one reminder email.
// A name with no email anywhere is reported back, so Ops can say whose reminders won't go out.
import { loadTeam, loadCalendar } from '../calendar';
import { emailsOf } from '../events';
import { teacherRows, lower } from './teachers';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// "Jacob Kyle, Nataraj Chaitanya" / "Jacob Kyle and Nataraj" / "A & B" → names
export const namesOf = s => String(s || '').split(/,|&|\band\b|;/i).map(x => x.trim()).filter(Boolean);

export async function emailBook() {
  const [team, profiles, cal] = await Promise.all([
    loadTeam().catch(() => []), teacherRows({ fresh: false }).catch(() => []), loadCalendar().catch(() => []),
  ]);
  const book = new Map();
  const add = (name, email) => { const n = lower(name), e = lower(email); if (n && EMAIL.test(e) && !book.has(n)) book.set(n, e); };
  for (const t of team) add(t.name, t.email);
  for (const r of profiles) { const v = r.values || r; add(v.name, v.email); add(v.preferred_name, v.email); }
  for (const ev of cal) { const nm = namesOf(ev.teachers), em = emailsOf(ev); if (nm.length === 1 && em.length === 1) add(nm[0], em[0]); }
  // A first name alone ("Nataraj") finds a full name that starts with it, when only one does
  const find = name => {
    const n = lower(name);
    if (EMAIL.test(n)) return n; // an address typed straight into Teachers
    if (book.has(n)) return book.get(n);
    if (/\s/.test(n)) return '';
    const hits = [...new Set([...book].filter(([k]) => k.split(/\s+/)[0] === n).map(([, e]) => e))];
    return hits.length === 1 ? hits[0] : '';
  };
  return find;
}

// teachers (and an optional course host) → { emails: 'a@x, b@y', missing: ['Name'] }
export function emailsFor(find, teachers, host = '') {
  const out = [], missing = [];
  for (const name of [...namesOf(teachers), ...namesOf(host)]) {
    const e = find(name);
    if (e) { if (!out.includes(e)) out.push(e); } else if (!missing.includes(name)) missing.push(name);
  }
  return { emails: out.join(', '), missing };
}

export const missingNote = missing => missing.length
  ? ` No email on file for ${missing.join(', ')}, so they won’t get reminders: add them under People, or type their email in the session’s Reminder emails.`
  : '';
