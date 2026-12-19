// Teacher asks (Jake, 19 Dec 2026): a Teacher step in Workflows can email the session's teacher before it's due. Two emails, both editable on the step:
//   - the First email reminder, N days before the session ("please send this as soon as you can; it's due …")
//   - the Deadline email, on the step's due day (its "When"), only if it isn't in yet
// e.g. Meditation Mondays "Send session title and short description": first email 30 days before, deadline 14 days before.
// Each goes only while the teacher's task is still open: once it's in, the task has ticked itself off (or was never made, because
// onboarding already had it), and nothing more is sent.
// Who gets it: the teacher the task belongs to, i.e. whoever is named on that session (Program Design › Curriculum, the Master Schedule, or a
// teacher confirmed in Teacher Outreach). Nobody else: not the course host, not other teachers of the program.
// Catching up (Jake: "if things are behind, it sends an anthology email with things that are past due instead of multiple emails"): a teacher
// who is assigned after the first email's day gets it the next morning, worded for where it stands (still to come, due today, or past due),
// and whatever a teacher has waiting on the same morning goes in ONE email (teacherAskMails), not one per item.
// Each email is sent once: the teacher reminder log (lib/ops/reminderlog.js) records it as stage ask:<step> or due:<step>.
// Pure apart from the email layout: no reads or writes (scripts/ops-test/teacher-asks.mjs checks the rules).
import { layout, button, esc } from './email.js';
import { longDate } from '../dates.js';
import { fillCopy } from '../teachcopy-defaults.js';

export const addDays = (date, n) => { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// As in lib/ops/tasks.js (kept here so this file stays pure)
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const parseTag = desc => { const m = String(desc || '').match(/\[ep:([^:\]]+):([^:\]]+):([^\]]+)\]/); return m ? { key: `${m[1]}:${m[2]}`, who: m[3] } : null; };
const etDay = iso => iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : '';
// The log's stage names for one step's two emails
const askStage = step => `ask:${slug(step.task)}`;
const dueStage = step => `due:${slug(step.task)}`;

// The first email's day and the due day of one step for one session → { ask, due } (ask '' when the step doesn't email)
export function askDates(ev, step, askDays) {
  const due = addDays(ev.date, Number(step.offset_days) || 0);
  const a = Number(askDays) || 0;
  return { due, ask: a > 0 && /^teacher$/i.test(String(step.assign_to || '').trim()) ? addDays(ev.date, -a) : '' };
}

// tasks: open and done tasks (listTasks); cal: sessions; src: the step source (lib/ops/kindsteps.js); day: today (ET)
// sent(eventId, stage, who) → true if that email already went to that teacher (from the log). null when there's no log:
// then a late teacher is caught up only on the morning their task is made.
// → [{ task, ev, step, who, kind, due, stages }]: kind 'ask' (still to come), 'due' (due today) or 'late' (past due); who = the teacher's name
//   as the task carries it; stages: what to log once it's sent
export function teacherAsksFor({ tasks, cal, src, day, sent = null }) {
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
    if (!ask || day < ask) continue;
    const who = (t.labels || [])[0] || '';
    if (!who || /^teacher( \(unassigned\))?$/i.test(who)) continue;
    // Its own due date (staff may have moved it on the task) wins over the step's
    const dueOn = t.due || due;
    const where = day < dueOn ? 'ask' : day === dueOn ? 'due' : 'late';
    const item = (kind, stages) => out.push({ task: t, ev, step, who, kind, due: dueOn, stages });
    if (sent) {
      const askDone = sent(ev.id, askStage(step), who), dueDone = sent(ev.id, dueStage(step), who);
      // The first email not sent yet (on its day, or catching up a teacher named since): worded for where it stands
      if (!askDone) item(where, where === 'ask' ? [askStage(step)] : [askStage(step), dueStage(step)]);
      else if (where === 'due' && !dueDone) item('due', [dueStage(step)]);
    } else {
      const madeToday = etDay(t.createdAt) === day;
      if (where === 'due') item('due', [dueStage(step)]);
      else if (day === ask || madeToday) item(where, where === 'ask' ? [askStage(step)] : [askStage(step), dueStage(step)]);
    }
  }
  return out;
}

// The words, editable in Ops with the other teacher emails (lib/teachcopy-defaults.js: first_*, deadline_*, late_*, catchup_*)
const lowerFirst = s => s.charAt(0).toLowerCase() + s.slice(1);
const whatOf = a => String(a.step?.task || a.task.name.split(' — ')[0]).replace(/^\[[^\]]+\]\s*/, '');
const paras = s => s.split(/\n\s*\n/).map(x => `<p>${esc(x).replace(/\n/g, '<br>')}</p>`).join('');
const KEYS = { ask: 'first', due: 'deadline', late: 'late' };

// One teacher's emails for the morning → [{ subject, html, items }]: a single item gets its own email; two or more go in one
// round-up listing each, past due first, then due today, then the rest by due date
export function teacherAskMails(items, { name = '', words = {}, base }) {
  if (!items.length) return [];
  const first = String(name || '').split(' ')[0] || 'there';
  if (items.length === 1) {
    const a = items[0], what = whatOf(a), key = KEYS[a.kind];
    const vars = { first, title: a.ev.title, session: longDate(a.ev.date), due: longDate(a.due) };
    const subject = fillCopy(words, `${key}_subject`, { ...vars, task: what }).replace(/\s{2,}/g, ' ').trim();
    const body = fillCopy(words, `${key}_body`, { ...vars, task: lowerFirst(what) }).replace(/^Hi there,/, 'Hello,');
    const note = String(a.step?.details || '').trim();
    return [{ subject, items, html: layout(subject, `${paras(body)}${note ? `<p style="color:#6E6658">${esc(note)}</p>` : ''}${button(`${base}/ops`, 'Open your dashboard')}`) }];
  }
  const order = { late: 0, due: 1, ask: 2 };
  const list = [...items].sort((x, y) => order[x.kind] - order[y.kind] || x.due.localeCompare(y.due));
  const state = a => a.kind === 'late' ? `<b style="color:#A3402A">was due ${esc(longDate(a.due))}</b>` : a.kind === 'due' ? '<b>due today</b>' : `due by ${esc(longDate(a.due))}`;
  const rows = list.map(a => `<li style="margin-bottom:8px">${esc(whatOf(a))}<br><span style="color:#6E6658">${esc(a.ev.title)}, ${esc(longDate(a.ev.date))} · </span>${state(a)}</li>`).join('');
  const late = list.filter(a => a.kind === 'late').length;
  const subject = fillCopy(words, 'catchup_subject', { first, count: String(list.length) }).replace(/\s{2,}/g, ' ').trim();
  const body = fillCopy(words, 'catchup_body', { first, count: String(list.length), late: late ? ` ${late === 1 ? 'One is' : `${late} are`} already past due.` : '' })
    .replace(/^Hi there,/, 'Hello,').trim();
  return [{ subject, items: list, html: layout(subject, `${paras(body)}<ul style="padding-left:18px">${rows}</ul>${button(`${base}/ops`, 'Open your dashboard')}`) }];
}

// For the onboarding preview: one item's email as the daily job sends it
export const teacherAskEmail = ({ kind, task, ev, step, name = '', words = {}, base }) =>
  teacherAskMails([{ kind, task, ev, step, due: task.due || ev.date }], { name, words, base })[0];
