// Teacher asks (Jake, 19 Dec 2026): a Teacher step in Workflows can email the session's teacher before it's due, e.g. "Send session title and
// short description" asked 30 days before the session (please send it as soon as you can) and due 14 days before (a second email on the due day).
// Each email goes only while the teacher's task is still open: once the title and description are in, the task has ticked itself off (or was
// never made, because onboarding already had it), and nothing more is sent.
// Who gets it: the teacher the task belongs to, which is whoever is named on that session (Program Design › Curriculum, the Master Schedule, or a
// teacher confirmed in Teacher Outreach). Nobody else: not the course host, not other teachers of the program.
// A teacher named after the ask day still gets the ask, on the morning their task is first made (if it isn't already due).
// Pure apart from the email layout: no reads or writes (scripts/ops-test/teacher-asks.mjs checks the rules).
import { layout, button, esc } from './email.js';
import { longDate } from '../dates.js';
import { fillCopy } from '../teachcopy-defaults.js';

// As in lib/ops/tasks.js (kept here so this file stays pure)
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const parseTag = desc => { const m = String(desc || '').match(/\[ep:([^:\]]+):([^:\]]+):([^\]]+)\]/); return m ? { key: `${m[1]}:${m[2]}`, who: m[3] } : null; };

export const addDays = (date, n) => { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const etDay = iso => iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : '';

// The ask and due dates of one step for one session → { ask, due } (ask '' when the step doesn't email)
export function askDates(ev, step, askDays) {
  const due = addDays(ev.date, Number(step.offset_days) || 0);
  const a = Number(askDays) || 0;
  return { due, ask: a > 0 && /^teacher$/i.test(String(step.assign_to || '').trim()) ? addDays(ev.date, -a) : '' };
}

// tasks: open and done tasks (listTasks); cal: sessions; src: the step source (lib/ops/kindsteps.js); day: today (ET)
// → [{ task, ev, step, who, kind: 'ask' | 'due', due }]: who = the teacher's name as the task carries it
export function teacherAsksFor({ tasks, cal, src, day }) {
  const byId = Object.fromEntries(cal.map(e => [e.id, e]));
  const out = [];
  for (const t of tasks) {
    if (t.completed || / \(superseded\)$/.test(t.name || '')) continue;
    const p = parseTag(t.description); if (!p) continue;
    const [eventId, stepSlug] = p.key.split(':');
    const ev = byId[eventId]; if (!ev) continue;
    const step = src.for(ev).find(s => slug(s.task) === stepSlug);
    if (!step || !/^teacher$/i.test(String(step.assign_to).trim())) continue;
    const { ask, due } = askDates(ev, step, src.askOf(step));
    if (!ask) continue;
    const who = (t.labels || [])[0] || '';
    if (!who || /^teacher( \(unassigned\))?$/i.test(who)) continue;
    // Its own due date (staff may have moved it on the task) wins over the step's
    const dueOn = t.due || due;
    if (day === dueOn) out.push({ task: t, ev, step, who, kind: 'due', due: dueOn });
    else if (day < dueOn && (day === ask || (day > ask && etDay(t.createdAt) === day))) out.push({ task: t, ev, step, who, kind: 'ask', due: dueOn });
  }
  return out;
}

// The words, editable in Ops with the other teacher emails (lib/teachcopy-defaults.js, keys ask_* and due_*)
export function teacherAskEmail({ kind, task, ev, step, name = '', words = {}, base }) {
  const what = String(step?.task || task.name.split(' — ')[0]).replace(/^\[[^\]]+\]\s*/, '');
  const vars = { first: String(name || '').split(' ')[0] || 'there', task: what, title: ev.title, session: longDate(ev.date), due: longDate(task.due || ev.date) };
  const subject = fillCopy(words, kind === 'due' ? 'due_subject' : 'ask_subject', vars).replace(/\s{2,}/g, ' ').trim();
  const body = fillCopy(words, kind === 'due' ? 'due_body' : 'ask_body', { ...vars, task: what.charAt(0).toLowerCase() + what.slice(1) }).replace(/^Hi there,/, 'Hello,');
  const note = String(step?.details || '').trim();
  return {
    subject,
    html: layout(subject, `${body.split(/\n\s*\n/).map(x => `<p>${esc(x).replace(/\n/g, '<br>')}</p>`).join('')}
      ${note ? `<p style="color:#6E6658">${esc(note)}</p>` : ''}
      ${button(`${base}/ops`, 'Open your dashboard')}`),
  };
}
