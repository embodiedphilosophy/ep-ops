// Email reminders for tasks (Jake, 18 Dec 2026: a task given to a program's teacher, who "would then receive an email reminder about it").
// A task that should email its person carries [remind:<email>] in its description, like the other task tags. The daily job emails
// that address the day before the task is due and on the day, while it is still open. The same tag lets a teacher who isn't on the
// Team tab see the task when they sign in (lib/ops/tasks.js visibleTo).
// Pure apart from the email layout: no reads or writes here (scripts/ops-test/task-reminders.mjs checks the rules).
import { layout, button, esc } from './email.js';
import { longDate } from '../dates.js';

const TAG = /\[remind:([^\]\s]+@[^\]\s]+)\]/;
export const remindOf = desc => (String(desc || '').match(TAG) || [])[1] || '';
export const remindTag = email => `[remind:${String(email).trim().toLowerCase()}]`;

const plusDay = d => { const n = new Date(`${d}T12:00:00Z`); n.setUTCDate(n.getUTCDate() + 1); return n.toISOString().slice(0, 10); };

// The reminders to send on `day`: [{ email, task, when: 'tomorrow' | 'today' }]
export function taskRemindersFor(tasks, day) {
  const tomorrow = plusDay(day), out = [];
  for (const t of tasks) {
    if (t.completed || / \(superseded\)$/.test(t.name || '')) continue;
    const email = remindOf(t.description);
    if (!email || !t.due) continue;
    if (t.due === tomorrow) out.push({ email, task: t, when: 'tomorrow' });
    else if (t.due === day) out.push({ email, task: t, when: 'today' });
  }
  return out;
}

// What the task's note says, without the tags Ops keeps in it
export const plainNote = desc => String(desc || '').replace(/\[[a-z-]+:[^\]]*\]|\[[a-z-]+\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
const title = t => String(t.name || '').replace(/^\[[^\]]+\]\s*/, '');

export function taskReminderEmail({ task, when, name = '', base }) {
  const what = title(task);
  const short = what.split(' — ')[0];
  const note = plainNote(task.description);
  const hi = name ? `Hi ${esc(String(name).split(' ')[0])},` : 'Hello,';
  const subject = when === 'today' ? `Due today: ${short}` : `Due tomorrow: ${short}`;
  const html = layout(subject,
    `<p>${hi} a quick reminder from Embodied Philosophy: <b>${esc(what)}</b> is due ${when === 'today' ? 'today' : 'tomorrow'}, ${esc(longDate(task.due))}.</p>`
    + (note ? `<p style="white-space:pre-line">${esc(note)}</p>` : '')
    + `<p>When it’s done, tick it off in the dashboard so we know.</p>`
    + button(`${base}/ops`, 'Open the dashboard'));
  return { subject, html };
}
