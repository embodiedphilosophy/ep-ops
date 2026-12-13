// The teacher reminder email, shared by the daily job (a week before, the day before, the day of) and the
// program page's "Send teachers the link" button (app/api/ops/teacher-reminder), so both always send the same thing.
import { addDays, eventIdFromTag } from './tasks';
import { layout, button, esc } from './email';
import { inCircle } from './joinurl';
import { emailsOf } from '../events';
import { longDate } from '../dates';

// Who gets a session's reminders: every teacher and course host named on THAT session (its Teachers & Hosts and
// Course Host), each at their own address, plus any address already typed in its Teacher/Host Emails column.
// Names are looked up with find (lib/ops/teacheremails.js emailBook: Team tab, Teachers tab, earlier sessions), so a
// teacher named on the session gets the reminder even when nobody typed their email on that row. Nobody named on
// another session of the series, and nobody else on the Team tab, gets it.
// A session's course host who isn't also one of its teachers is told they're "hosting", not "teaching".
const low = s => String(s || '').trim().toLowerCase();
const namesIn = s => String(s || '').split(/,|&|\band\b|;/i).map(low).filter(Boolean);
export function recipientsFor(ev, byEmail, find = null) {
  const people = new Map();
  const teaching = namesIn(ev.teachers), hosts = namesIn(ev.course_host);
  const roleOf = n => {
    const first = n.split(/\s+/)[0];
    const hit = list => list.some(x => x === n || (n && x === first));
    return n && hit(hosts) && !hit(teaching) ? 'hosting' : 'teaching';
  };
  // 1. Everyone named on the session, at their own address
  if (find) {
    for (const n of teaching) { const e = low(find(n)); if (e && !people.has(e)) people.set(e, { name: byEmail[e]?.name || titleCase(n), role: 'teaching' }); }
    for (const n of hosts) { const e = low(find(n)); if (e && !people.has(e)) people.set(e, { name: byEmail[e]?.name || titleCase(n), role: teaching.includes(n) ? 'teaching' : 'hosting' }); }
  }
  // 2. Anyone else typed on the row
  for (const raw of emailsOf(ev)) {
    const email = low(raw);
    if (!email || people.has(email)) continue;
    const name = byEmail[email]?.name || byEmail[raw]?.name || '';
    people.set(email, { name, role: roleOf(low(name)) });
  }
  return people;
}
const titleCase = n => n.replace(/\b\p{L}/gu, c => c.toUpperCase());

// Reminder due on `day`: a week before, the day before, and the day of (every day of a multi-day event)
export function whenFor(ev, day) {
  const end = ev.end_date && ev.end_date > ev.date ? ev.end_date : ev.date;
  if (ev.date === addDays(day, 7)) return 'in one week';
  if (ev.date === addDays(day, 1)) return 'tomorrow';
  if (day >= ev.date && day <= end) return 'today';
  return '';
}

// linkOnly: sent by hand from the program page once the link is set, so the subject leads with the link
export function reminderEmail({ ev, when, p, link, tasks, base, linkOnly = false }) {
  const open = p.name ? tasks.filter(t => !t.completed && eventIdFromTag(t.description) === ev.id && t.labels.includes(p.name)) : [];
  const todo = open.length ? `<p><b>Still to send:</b></p><ul>${open.map(t => `<li>${esc(t.name.split(' — ')[0])} (due ${longDate(t.due)})</li>`).join('')}</ul>` : '';
  const hi = p.name ? `Hi ${esc(p.name.split(' ')[0])}` : 'Hello';
  const whenWords = when === 'today' ? 'today' : when === 'tomorrow' ? 'tomorrow' : `on ${longDate(ev.date)}`;
  return {
    subject: linkOnly ? `Your ${inCircle(ev) ? 'Circle' : 'Zoom'} link for ${ev.title} ${whenWords}` : `Reminder: you’re ${p.role} ${ev.title} ${when}`,
    html: layout(`${ev.title}: ${linkOnly ? whenWords : when}`, `<p>${hi}, ${linkOnly ? 'here is the link for' : `a reminder that you’re ${p.role}`} <b>${esc(ev.title)}</b> ${when === 'today' ? 'today' : 'on <b>' + longDate(ev.date) + '</b>'}${ev.time ? ' at <b>' + esc(ev.time) + '</b>' : ''}.</p>
      ${inCircle(ev) ? (link ? `<p><b>Join in Circle:</b> <a href="${esc(link)}">${esc(link)}</a></p>` : '<p>The Circle event link will follow from the team.</p>')
        : link ? `<p><b>Zoom:</b> <a href="${esc(link)}">${esc(link)}</a></p>` : '<p>The Zoom link will follow from the team.</p>'}
      ${todo}${p.name ? button(`${base}/ops`, 'Open your dashboard') : ''}`),
  };
}

// "Send teachers the link": the wording staff see (and can change) before it goes. {first name} becomes each teacher's first name.
export function linkDraft({ ev, when, link }) {
  const whenWords = when === 'today' ? 'today' : when === 'tomorrow' ? 'tomorrow' : `on ${longDate(ev.date)}`;
  const where = inCircle(ev) ? 'Circle' : 'Zoom';
  return {
    subject: `Your ${where} link for ${ev.title} ${whenWords}`,
    message: `Hi {first name},\n\nHere is the ${where} link for ${ev.title} ${whenWords}${ev.time ? ` at ${ev.time}` : ''}:\n${link}\n\nThank you, and see you there.`,
  };
}
// The edited wording as an email: paragraphs kept, links clickable, the dashboard button for people on the Team tab
export function customEmail({ subject, message, p, base, title }) {
  const first = p.name ? p.name.split(' ')[0] : '';
  const text = String(message).replace(/\{first name\}/gi, first || 'there').replace(/^Hi there,/, 'Hello,');
  const html = text.split(/\n{2,}/).map(par => `<p>${esc(par).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>')}</p>`).join('');
  return { subject: String(subject).replace(/\{first name\}/gi, first || '').replace(/\s{2,}/g, ' ').trim(), html: layout(title, html + (p.name ? button(`${base}/ops`, 'Open your dashboard') : '')) };
}
