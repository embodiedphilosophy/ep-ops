import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { listTasks, createTask, updateTask, addComment, listComments, reopenTask, deleteTask } from '@/lib/ops/taskstore';
import { isStaff, canEditEvents } from '@/lib/ops/nav';
import { refreshSite } from '@/lib/ops/refresh';
import { loadCalendar } from '@/lib/calendar';
import { visibleTo, ownersOf, parseTag, loadTeam, addDays, PLACEHOLDERS } from '@/lib/ops/tasks';
import { todayET } from '@/lib/events';
import { sendEmail, layout, button, esc } from '@/lib/ops/email';
import { REPEATS, REPEAT_SHORT, withRepeat, repeatOf, seriesTag, datesBetween, MAX_IN_SERIES } from '@/lib/ops/repeat';
import { remindTag } from '@/lib/ops/taskreminders';
import { teachersOf } from '@/lib/ops/pickers';
import { programsOf, progTag } from '@/lib/ops/taskgroups';
import { likeTasks, stepOf, findStep, bareName } from '@/lib/ops/tasklike';
import { readWorkflows, saveStep, addStep } from '@/lib/ops/workflowstab';
import { checkStep } from '@/lib/ops/workflows';
import { readAssign, kindOfEvent, progOf } from '@/lib/ops/taskgroups';
import { readRange, toObjects } from '@/lib/google';
import { syncTasksSoon } from '@/lib/ops/tasksoon';
import { nameOf } from '@/lib/ops/workflows';
import { customNames } from '@/lib/ops/workflownames';
import { emailBook } from '@/lib/ops/teacheremails';
import { longDate } from '@/lib/dates';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // "Make this a workflow step" makes its tasks right after (lib/ops/tasksoon.js)

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const bare = name => String(name).replace(/^\[[^\]]+\]\s*/, '');
const PLACEHOLDER_SLUGS = new Set(PLACEHOLDERS.map(slug));
const withoutBlock = d => String(d || '').replace(/\s*\[blocked:[^\]]+\]/g, '');

// Staff can also reach any task that is a calendar item given to someone ([cal:…]), to hand it on from the calendar's pop-up
async function findTask(user, id) {
  const can = list => isStaff(user) ? list.filter(t => /\[cal:/.test(t.description || '') || visibleTo(user, [t]).length) : visibleTo(user, list);
  const find = async fresh => can(await listTasks({ fresh })).find(t => t.id === id);
  return (await find(false)) || (await find(true));
}

// Tell people about a task, best effort (never fails the action)
async function notify(people, subject, bodyHtml, base) {
  for (const p of people) {
    if (!p?.email) continue;
    try { await sendEmail({ to: p.email, subject, html: layout(subject, bodyHtml + button(`${base}/ops`, 'Open the dashboard')) }); }
    catch (e) { console.error('Task email failed', e.message); }
  }
}

// What "Delete all like it" would take with it: the open tasks like this one (lib/ops/tasklike.js), and the workflow step that makes
// them, if the daily sync made them and the person may change workflows
async function likeOf(user, task) {
  const [all, cal] = await Promise.all([listTasks({ fresh: true }), loadCalendar().catch(() => [])]);
  const byId = Object.fromEntries(cal.map(e => [e.id, e]));
  const like = likeTasks(task, isStaff(user) ? all : visibleTo(user, all), byId);
  let step = null;
  const want = stepOf(task, byId);
  if (want && canEditEvents(user)) {
    const s = findStep(want, (await readWorkflows().catch(() => ({ steps: [] }))).steps);
    if (s) step = { row: s.row, task: s.task, track: s.track, kind: nameOf(s.track, {}, await customNames()) };
  }
  return { ...like, step };
}

// GET ?id=…  → the task's comments;  GET ?like=…  → what "Delete all like it" would delete ({ count, by, first, last, step })
export async function GET(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  const likeId = new URL(req.url).searchParams.get('like');
  if (likeId) {
    if (!isStaff(user)) return NextResponse.json({ error: 'Only staff can delete tasks' }, { status: 403 });
    const task = await findTask(user, likeId);
    if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    try {
      const l = await likeOf(user, task);
      return NextResponse.json({ count: l.tasks.length, by: l.by, name: bareName(task.name), first: l.tasks[0]?.due || '', last: l.tasks.at(-1)?.due || '', step: l.step });
    } catch (e) { return NextResponse.json({ error: 'Couldn’t look for tasks like it. Try again.' }, { status: 502 }); }
  }
  const id = new URL(req.url).searchParams.get('id');
  if (!(await findTask(user, id))) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  try { return NextResponse.json({ comments: await listComments(id) }); }
  catch (e) { return NextResponse.json({ error: 'Couldn’t load comments. Try again.' }, { status: 502 }); }
}

// POST { action: 'create', name, due, who, event?, note?, repeat?, until?, remind?, cal? }  → a new task (staff only); repeat: a key of REPEATS (lib/ops/repeat.js);
// until: the last date of a repeating task (every task of the series is made now, one per date); who: someone on the team, or a
// teacher or host named on the chosen event (they then always get email reminders); remind: email a team member reminders too;
// cal: a Master Schedule calendar item's id, when the task is that item given to someone (tagged [cal:…], one open task per item)
// POST { id, action: snooze|block|unblock|norepeat|delete|delete-like|comment|assign|undo, days? | date?, who?, text?, step? }
// delete-like: this task and every open task like it; step: true also switches off the workflow step that makes them
// to-workflow: { id, action: 'to-workflow', kind?, owner: 'person'|'Teacher'|'Course Host', whole? } makes a hand-added task a step of its kind's
//   workflow, timed as it is now from its session (or from the program's first session), so every program of that kind gets it
// link: { id, action: 'link', event } puts the task under a session (its id) or a whole program (prog:<series>); event '' takes it out
export async function POST(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.action === 'create') return create(user, body, process.env.OPS_URL || new URL(req.url).origin);
  const { id, action, days, date, who, text } = body;
  const task = await findTask(user, id);
  if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  const team = await loadTeam();
  const base = process.env.OPS_URL || new URL(req.url).origin;
  const me = user.name || user.email;
  const title = esc(bare(task.name));
  try {
    if (action === 'snooze') {
      const today = todayET();
      // A picked date (up to 90 days out), or 1–30 days from today
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) && date > today && date <= addDays(today, 90)
        ? date : addDays(today, Math.min(Math.max(Number(days) || 1, 1), 30));
      await updateTask(id, { due });
      await addComment(id, `**${me}** snoozed this to ${due}.`).catch(() => {});
      return NextResponse.json({ ok: true, due });
    }
    if (action === 'block') {
      const person = team.find(m => m.name === who);
      if (!person) return NextResponse.json({ error: 'Pick someone from the team' }, { status: 400 });
      await updateTask(id, { description: `${withoutBlock(task.description)}\n\n[blocked:${person.name}]` });
      const note = String(text || '').trim().slice(0, 1000);
      await addComment(id, `**${me}** marked this blocked, waiting on ${person.name}${note ? `: ${note}` : '.'}`).catch(() => {});
      if (person.email !== user.email) await notify([person], `${me} is waiting on you`,
        `<p><b>${esc(me)}</b> can’t finish <b>${title}</b> until you help.</p>${note ? `<p>“${esc(note)}”</p>` : ''}`, base);
      return NextResponse.json({ ok: true, blockedOn: person.name });
    }
    if (action === 'delete') {
      if (!isStaff(user)) return NextResponse.json({ error: 'Only staff can delete tasks' }, { status: 403 });
      const r = await deleteTask(id, task.name);
      console.log('Task deleted', id, 'by', me, r.retired ? '(retired: made from a workflow)' : '');
      return NextResponse.json({ ok: true, retired: !!r.retired });
    }
    if (action === 'delete-like') {
      if (!isStaff(user)) return NextResponse.json({ error: 'Only staff can delete tasks' }, { status: 403 });
      const l = await likeOf(user, task);
      let removed = 0, retired = 0;
      for (const t of l.tasks) { const r = await deleteTask(t.id, t.name); if (r?.retired) retired++; else removed++; }
      let stepOff = '';
      if (body.step && l.step) {
        await saveStep(l.step.row, { active: false }, { who: me });
        refreshSite();
        stepOff = l.step.task;
      }
      console.log('Tasks deleted like', id, 'by', me, `${removed} deleted, ${retired} retired`, stepOff ? `(step off: ${stepOff})` : '');
      return NextResponse.json({ ok: true, count: removed + retired, stepOff, stepKind: l.step?.kind || '' });
    }
    if (action === 'to-workflow') {
      if (!canEditEvents(user)) return NextResponse.json({ error: 'Only Jacob, Irene and Floss can change workflows' }, { status: 403 });
      if (task.createdBy === '') return NextResponse.json({ error: 'This one already comes from a workflow' }, { status: 400 });
      const cal = await loadCalendar();
      const series = progOf(task.description);
      const epId = (String(task.description || '').match(/\[ep:([^:\]]+):/) || [])[1];
      const evs = series ? cal.filter(e => e.series === series).sort((a, b) => a.date.localeCompare(b.date)) : cal.filter(e => e.id === epId);
      const ev = evs[0];
      if (!ev) return NextResponse.json({ error: 'Put it under a session or program first (Program, above), so it knows what to count from' }, { status: 400 });
      if (!task.due) return NextResponse.json({ error: 'Give it a due date first' }, { status: 400 });
      const [assign, names, wfNow, defs] = await Promise.all([readAssign({ fresh: true }), customNames({ fresh: true }), readWorkflows({ fresh: true }),
        readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:A50").then(toObjects).catch(() => [])]);
      const kinds = [...defs.map(r => String(r.track).toUpperCase()).filter(Boolean), ...Object.keys(names).filter(k => /^K-/.test(k))];
      const kind = String(body.kind || kindOfEvent(ev, assign)).toUpperCase();
      const whole = body.whole === undefined ? !!series : !!body.whole;
      const owner = ['Teacher', 'Course Host'].includes(body.owner) ? body.owner : (task.labels[0] || '');
      const offset = Math.round((Date.parse(`${task.due}T12:00:00Z`) - Date.parse(`${ev.date}T12:00:00Z`)) / 864e5);
      const name = bareName(task.name);
      const c = checkStep({ track: kind, task: name, assign_to: owner, offset_days: String(offset), details: '', anchor: whole ? 'Whole program' : 'Each event', active: true },
        { tracks: kinds, others: wfNow.steps.filter(x => x.track === kind) });
      if (c.errors) return NextResponse.json({ error: Object.values(c.errors)[0] }, { status: 400 });
      const cadence = wfNow.steps.find(x => x.track === kind && x.cadence)?.cadence || 'All';
      await addStep({ ...c.values, cadence, source: 'Ops' }, { who: me });
      // This task becomes that step's task for its session, so the sync doesn't make a second one: the step's tag on the session it counts from
      const tag = `[ep:${ev.id}:${slug(name)}:${slug(['Teacher', 'Course Host'].includes(owner) ? (task.labels[0] || owner) : owner)}]`;
      if (!String(task.description || '').includes(tag)) await updateTask(id, { description: `${String(task.description || '').replace(/\s*\[ep:[^\]]+\]/g, '')}\n${tag}` });
      await addComment(id, `**${me}** made this a step of the ${nameOf(kind, {}, names)} workflow, so every program of that kind gets it.`).catch(() => {});
      refreshSite();
      syncTasksSoon('Task made a workflow step');
      return NextResponse.json({ ok: true, kind, kindName: nameOf(kind, {}, names), when: offset, whole });
    }
    if (action === 'link') {
      if (!isStaff(user)) return NextResponse.json({ error: 'Only staff can move tasks' }, { status: 403 });
      if (task.createdBy === '' && /\[ep:/.test(task.description || '')) return NextResponse.json({ error: 'This one comes from a workflow, so it stays with its session' }, { status: 400 });
      const to = String(body.event || '');
      const cal = to ? await loadCalendar().catch(() => []) : [];
      const series = to.startsWith('prog:') ? to.slice(5) : '';
      const prog = series ? programsOf(cal.filter(e => e.series === series && !/cancel/i.test(e.status || ''))).find(p => p.series === series) : null;
      const ev = !series && to ? cal.find(e => e.id === to) : null;
      if (to && !prog && !ev) return NextResponse.json({ error: 'That isn’t on the calendar any more' }, { status: 400 });
      const name = bareName(task.name);
      const owner = slug(task.labels[0] || 'team');
      // The old link's lines and tags out, the new ones in
      let description = String(task.description || '').replace(/^(Event|Program): .*$/gm, '').replace(/\s*\[ep:[^\]]+\]/g, '').replace(/\s*\[prog:[^\]]+\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
      if (prog) description = `${description ? description + '\n\n' : ''}Program: ${prog.name}, ${prog.first} to ${prog.last}\n${progTag(series)}`;
      if (ev) description = `${description ? description + '\n\n' : ''}Event: ${ev.title}, ${ev.date}\n[ep:${ev.id}:${slug(name)}:${owner}]`;
      const role = (task.name.match(/^\[[^\]]+\]\s*/) || [''])[0];
      const full = prog ? `${role}${name} — ${prog.name} (${prog.first})` : ev ? `${role}${name} — ${ev.title} (${ev.date})` : `${role}${name}`;
      await updateTask(id, { name: full, description });
      await addComment(id, `**${me}** ${prog ? `put this under ${prog.name} (the whole program)` : ev ? `put this under ${ev.title}, ${ev.date}` : 'took this off its event'}.`).catch(() => {});
      return NextResponse.json({ ok: true });
    }
    if (action === 'norepeat') {
      // A series with an end date already has its later tasks: stopping it takes away the open ones after this one
      const rep = repeatOf(task.description);
      let removed = 0;
      if (rep?.until) {
        const later = (await listTasks({ fresh: true })).filter(t => t.id !== id && !t.completed && t.due > task.due && String(t.description || '').includes(seriesTag(rep.how, rep.series)));
        for (const t of later) { await deleteTask(t.id, t.name); removed++; }
      }
      await updateTask(id, { description: String(task.description || '').replace(/\s*\[repeat:[^\]]+\]/g, '') });
      await addComment(id, `**${me}** stopped this repeating${removed ? ` and removed the ${removed} still to come` : ''}.`).catch(() => {});
      return NextResponse.json({ ok: true, removed });
    }
    if (action === 'unblock') {
      await updateTask(id, { description: withoutBlock(task.description) });
      await addComment(id, `**${me}** cleared the block.`).catch(() => {});
      return NextResponse.json({ ok: true });
    }
    if (action === 'comment') {
      const body = String(text || '').trim().slice(0, 2000);
      if (!body) return NextResponse.json({ error: 'Write something first' }, { status: 400 });
      await addComment(id, `**${me}**: ${body}`);
      const blocked = team.find(m => m.name === task.blockedOn);
      const others = [...ownersOf(task, team), ...(blocked ? [blocked] : [])]
        .filter((m, i, a) => m.email !== user.email && a.findIndex(x => x.email === m.email) === i);
      await notify(others, `New comment: ${bare(task.name).split(' — ')[0]}`, `<p><b>${esc(me)}</b> commented on <b>${title}</b>:</p><p>“${esc(body)}”</p>`, base);
      return NextResponse.json({ ok: true });
    }
    // Untick a task: anyone who can see it can reopen it (a mis-click, or it wasn't really finished)
    if (action === 'undo' || action === 'reopen') {
      if (!task.completed) return NextResponse.json({ ok: true });
      // [auto-undone] keeps the automatic job from closing it again
      if (task.auto) await updateTask(id, { description: task.description.replace(/\[auto:[^\]]+\]/, '[auto-undone]') });
      await reopenTask(id);
      await addComment(id, task.auto ? `**${me}** reopened this: the automatic tick was wrong.` : `**${me}** unticked this.`).catch(() => {});
      return NextResponse.json({ ok: true });
    }
    // Hand a task to someone else on the team (any staff member, for any task they can see).
    // It leaves the giver's list and lands on the new owner's, with a comment and an email.
    if (action === 'assign') {
      if (!isStaff(user)) return NextResponse.json({ error: 'Only staff can reassign tasks' }, { status: 403 });
      const person = team.find(m => m.name === who);
      if (!person) return NextResponse.json({ error: 'Pick someone from the team' }, { status: 400 });
      if (task.labels.length === 1 && task.labels[0] === person.name) return NextResponse.json({ error: `It’s already with ${person.name.split(' ')[0]}` }, { status: 400 });
      // The [ep:…] tag tells the daily sync whose task this is. A placeholder ("Teacher (unassigned)") becomes
      // the new person. A real person's tag is left alone, so the sync doesn't move the task back to whoever
      // the calendar names; it only moves it again if the calendar itself changes.
      const p = parseTag(task.description);
      const description = p && PLACEHOLDER_SLUGS.has(p.who) ? task.description.replace(p.tag, p.tag.replace(/:[^:\]]+\]$/, `:${slug(person.name)}]`)) : task.description;
      const from = task.labels.length ? task.labels.join(', ') : '';
      try { await updateTask(id, { name: bare(task.name), labels: [person.name], description }); }
      catch { await updateTask(id, { name: `[${person.name}] ${bare(task.name)}`, description }); }
      await addComment(id, `**${me}** assigned this to ${person.name}${from ? ` (was ${from})` : ''}.`).catch(() => {});
      if (person.email !== user.email) await notify([person], `New task: ${bare(task.name).split(' — ')[0]}`, `<p>${esc(me)} assigned you <b>${title}</b>${task.due ? `, due ${esc(task.due)}` : ''}.</p>`, base);
      return NextResponse.json({ ok: true, assigned: person.name });
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    console.error('Task action failed', action, e.message);
    return NextResponse.json({ error: e.rateLimited ? 'The task list is busy. Try again in a minute.' : 'Couldn’t save the task. Try again shortly.' }, { status: 502 });
  }
}

// Quick add: a task for anyone on the team, optionally tied to an event (it then counts on that event's
// readiness drawer and groups under it on Today). Owners are labels, as for every other task.
async function create(user, { name, due, who, event, note, repeat, until, remind, cal }, base) {
  if (!isStaff(user)) return NextResponse.json({ error: 'Only staff can add tasks' }, { status: 403 });
  const title = String(name || '').trim().slice(0, 200);
  if (!title) return NextResponse.json({ error: 'Name the task first' }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(due || ''))) return NextResponse.json({ error: 'Pick a due date' }, { status: 400 });
  if (repeat && !REPEATS[repeat]) return NextResponse.json({ error: 'Pick how often it repeats' }, { status: 400 });
  // Every date of the series, when it has an end date; otherwise just the first
  let dates = [due];
  if (repeat && until) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(until)) || until < due) return NextResponse.json({ error: 'The end date has to be on or after the first due date' }, { status: 400 });
    dates = datesBetween(due, repeat, until);
    if (dates.length > MAX_IN_SERIES) return NextResponse.json({ error: `That makes more than ${MAX_IN_SERIES} tasks. Pick an earlier end date.` }, { status: 400 });
  }
  const team = await loadTeam();
  // event: one session's id, or prog:<series> for a program as a whole (its name, first date and every session's teachers)
  const sched = event ? await loadCalendar().catch(() => []) : [];
  const series = String(event || '').startsWith('prog:') ? String(event).slice(5) : '';
  const prog = series ? programsOf(sched.filter(e => e.series === series && !/cancel/i.test(e.status || ''))).find(p => p.series === series) : null;
  if (series && !prog) return NextResponse.json({ error: 'That program isn’t on the calendar any more' }, { status: 400 });
  const ev = prog ? { id: '', title: prog.name, date: prog.first, teachers: prog.sessions.map(e => e.teachers).join(', '), course_host: prog.sessions.map(e => e.course_host).join(', ') }
    : event ? sched.find(e => e.id === event) : null;
  // The owner: someone on the team, or a teacher or host named on the chosen event (their address from People, the Teachers tab or earlier sessions)
  let person = team.find(m => m.name === who);
  let teacher = false;
  // Staff who also teach the event stay staff; a teacher (on the Team tab as one, or not on it at all) is looked up by address
  if (ev && (!person || String(person.type || '').toLowerCase() === 'teacher')) {
    const named = teachersOf(ev).find(n => n.toLowerCase() === String(who || '').trim().toLowerCase());
    if (named) {
      const email = (await emailBook().catch(() => null))?.(named) || '';
      if (!email) return NextResponse.json({ error: `There’s no email on file for ${named}, so they can’t get reminders. Add it under Teacher Outreach › People first.` }, { status: 400 });
      person = { name: person?.name || named, email: person?.email || email.toLowerCase(), roles: [] };
      teacher = true;
    }
  }
  if (!person && !who) person = team.find(m => m.email === user.email);
  if (!person) return NextResponse.json({ error: ev ? 'Pick someone from the team or a teacher of this event' : 'Pick someone from the team' }, { status: 400 });
  // Teachers always get email reminders (that's how they hear about it); team members when asked
  const reminds = (teacher || remind) && person.email;

  let description = String(note || '').trim().slice(0, 2000);
  let full = title;
  if (prog) {
    full = `${title} — ${ev.title} (${ev.date})`;
    description = `${description ? description + '\n\n' : ''}Program: ${ev.title}, ${prog.first} to ${prog.last}\n${progTag(series)}`;
  } else if (ev) {
    full = `${title} — ${ev.title} (${ev.date})`;
    description = `${description ? description + '\n\n' : ''}Event: ${ev.title}, ${ev.date}\n[ep:${ev.id}:${slug(title)}:${slug(person.name)}]`;
  }
  if (reminds) description = `${description ? description + '\n' : ''}${remindTag(person.email)}`;
  if (cal) {
    if (!/^[\w.:-]{1,160}$/.test(String(cal))) return NextResponse.json({ error: 'That calendar item can’t be given to someone' }, { status: 400 });
    if (dates.length > 1) return NextResponse.json({ error: 'A calendar item can’t repeat' }, { status: 400 });
    const tag = `[cal:${cal}]`;
    const had = (await listTasks({ fresh: true }).catch(() => [])).find(t => !t.completed && String(t.description || '').includes(tag));
    if (had) return NextResponse.json({ error: `It’s already with ${(had.labels || []).join(', ') || 'someone'}. Refresh the page to see it.` }, { status: 409 });
    description = `${description ? description + '\n\n' : ''}${tag}`;
  }
  if (repeat) description = withRepeat(description, repeat, crypto.randomUUID().replace(/-/g, '').slice(0, 12), dates.length > 1 || until ? until : '');
  const me = user.name || user.email;
  try {
    let first = null, made = 0;
    for (const d of dates) {
      const t = await createTask({ name: full, due: d, labels: [person.name], description, createdBy: me });
      if (t?.id) { first ||= t; made++; await addComment(t.id, `**${me}** added this${dates.length > 1 ? ` (${made} of ${dates.length})` : ''}.`).catch(() => {}); }
    }
    if (person.email && person.email !== user.email) {
      const series = dates.length > 1
        ? `<p>${esc(me)} added a task for you: <b>${esc(title)}</b>${ev ? `, for ${esc(ev.title)}` : ''}. It’s ${esc(REPEAT_SHORT[repeat].toLowerCase().replace(/^repeats /, ''))}, ${dates.length} times, from ${esc(longDate(dates[0]))} to ${esc(longDate(dates.at(-1)))}.</p>`
        : `<p>${esc(me)} added a task for you: <b>${esc(title)}</b>${ev ? `, for ${esc(ev.title)}` : ''}, due ${esc(longDate(due))}.</p>`;
      await notify([person], `New task: ${title}`, series + (reminds ? '<p>We’ll email you a reminder the day before each due date and on the day.</p>' : ''), base);
    }
    return NextResponse.json({ ok: true, id: first?.id || null, made });
  } catch (e) {
    console.error('Task create failed', e.message);
    return NextResponse.json({ error: 'Couldn’t add the task. Try again shortly.' }, { status: 502 });
  }
}
