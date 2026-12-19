import { NextResponse } from 'next/server';
import { loadTeam, loadTemplates, loadCalendar } from '@/lib/calendar';
import { syncTasks, addDays, dedupe, needsOwner, ownersOf, NUDGE_DAYS, needsYouFor } from '@/lib/ops/tasks';
import { syncPayables } from '@/lib/ops/payables';
import { listTasks } from '@/lib/ops/taskstore';
import { runRecurring } from '@/lib/ops/recurring';
import { runAutoComplete } from '@/lib/ops/autocomplete';
import { sendMotionDigest } from '@/lib/ops/motiondigest';
import { runCircleSync, liveAllowed } from '@/lib/ops/circlesync';
import { circleConfigured } from '@/lib/circle';
import { refreshSite } from '@/lib/ops/refresh';
import { sendEmail, layout, button, esc } from '@/lib/ops/email';
import { joinUrlFor, seriesLinksOf } from '@/lib/ops/joinurl';
import { runOnboardReminders } from '@/lib/ops/onboardreminders';
import { loadInvites } from '@/lib/ops/faculty';
import { readinessRows } from '@/lib/ops/readiness';
import { entryFor } from '@/lib/ops/programentry';
import { recipientsFor, whenFor, reminderEmail, slidesEmail, mailWords } from '@/lib/ops/teacherreminder';
import { loadPages, droppedOf, offeringKey } from '@/lib/teach';
import { logReminder, STAGE_OF, remindersBetween } from '@/lib/ops/reminderlog';
import { taskRemindersFor, taskReminderEmail } from '@/lib/ops/taskreminders';
import { teacherAsksFor, teacherAskMails } from '@/lib/ops/teacherasks';
import { teacherStepSource } from '@/lib/ops/tasks';
import { emailBook } from '@/lib/ops/teacheremails';
import { todayET, reminderRows, emailsOf } from '@/lib/events';
import { longDate } from '@/lib/dates';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { fillOwnLinks, zoomTrouble } from '@/lib/ops/zoomlinks';
import { runNudges, mondayLines } from '@/lib/mentee/yearjobs';
import { runPairChats } from '@/lib/mentee/pairchats';

// Daily (vercel.json cron): fill Motion from the calendar and send teaching reminders.
// Emails it sends: one nudge to a task's owners when it is 3 days overdue, task reminders ([remind:email], the day before and on the day), teacher emails from Workflows steps (first email reminder and deadline email, to that session's teacher, only while not done; several at once go in one round-up), reminders to every teacher and course host named on each session (plus any address in its Teacher/Host Emails column), a slides request
// to that session’s teachers the day after, and a one-time
// "your course page is live" note to a course page’s teachers when its status becomes published.
// Run by hand: /api/ops/daily?key=CRON_SECRET  (add &only=sync to just fill Motion)
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const joinUrl = (ev, seriesLinks, day) => joinUrlFor(ev, seriesLinks, undefined, day);
// The workflow steps and calendar, read once per run (for the teacher asks)
let askSrcP = null;
const askSrc = () => (askSrcP ||= teacherStepSource());
let askCalP = null;
const askCal = () => (askCalP ||= loadCalendar());
// Which teacher asks already went (the reminder log), so each is sent once and a teacher named late is caught up. null without the log.
async function askSent(find) {
  const today = todayET();
  const rows = await remindersBetween(addDays(today, -400), addDays(today, 400)).catch(() => null);
  if (!rows) return null;
  const done = new Set(rows.filter(r => r.ok && /^(ask|due):/.test(r.stage)).map(r => `${r.event_id}|${r.stage}|${String(r.email).toLowerCase()}`));
  return (eventId, stage, who) => done.has(`${eventId}|${stage}|${String(find(who) || '').toLowerCase()}`);
}
// The morning's teacher asks, one email per teacher → [{ email, who, ev, mail, items }] (who without an address: email '')
async function askMailsFor({ tasks, day, find, byEmail, words, sent }) {
  const items = teacherAsksFor({ tasks, cal: await askCal(), src: await askSrc(), day, sent });
  const by = new Map();
  for (const a of items) { const e = String(find(a.who) || '').toLowerCase(), k = e || `?${a.who}`; if (!by.has(k)) by.set(k, []); by.get(k).push(a); }
  return [...by].map(([k, list]) => {
    const email = k.startsWith('?') ? '' : k;
    return { email, who: list[0].who, items: list, mail: teacherAskMails(list, { name: byEmail[email]?.name || list[0].who, words: words(list[0].ev), base: words.base })[0] };
  });
}

// The day after a session: ask its teachers for their slides as a PDF (only for tracks whose Task Templates
// have a Teacher "slides" row). EP staff on the Team tab (anyone whose type isn't teacher) are left out.
// An offering whose onboarding has its slides taken out (Ops, Dec 18 2026) gets no request.
function slidesDue(cal, tpls, byEmail, day, pages = []) {
  const slideRows = tpls.filter(t => /^teacher$/i.test(String(t.assign_to).trim()) && /slide/i.test(t.task));
  const tracks = new Set(slideRows.map(t => t.track.toUpperCase()));
  const noSlides = new Set(pages.filter(p => droppedOf(p).some(x => /slide/i.test(x))).map(p => p.offering));
  const out = [];
  for (const ev of cal) {
    if (!tracks.has(ev.track) || addDays(ev.end_date && ev.end_date > ev.date ? ev.end_date : ev.date, 1) !== day) continue;
    if (noSlides.has(offeringKey(ev))) continue;
    for (const email of emailsOf(ev)) {
      const t = byEmail[email];
      if (t && String(t.type).toLowerCase() !== 'teacher') continue;
      out.push({ ev, email, name: t?.name || '' });
    }
  }
  return out;
}

// Modes (all need ?key=CRON_SECRET):
//   (none)                       the real daily run: Motion sync, auto-complete, Circle events (dry run unless
//                                CIRCLE_EVENT_SYNC=live) and reminders (no other emails)
//   &only=sync                   just fill Motion
//   &preview=21                  SENDS NOTHING. Lists every reminder due in the next 21 days, who gets it, and its Zoom link
//   &test_to=EMAIL&event=ID      sends ONE reminder for that event to EMAIL only (subject starts [TEST]); nobody else
//                                is emailed, no Motion changes. EMAIL must be a director on the Team tab. Optional &when=today|tomorrow|in one week
export async function GET(req) {
  askSrcP = null; askCalP = null; // fresh each run
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const base = process.env.OPS_URL || url.origin;
  const only = url.searchParams.get('only');
  const preview = Number(url.searchParams.get('preview') || 0);
  // &digest=preview: SENDS NOTHING. Who would get Monday's "your week" email, and what it would list
  if (url.searchParams.get('digest') === 'preview') {
    const [team, tasks] = await Promise.all([loadTeam({ fresh: true }), listTasks({ fresh: true }).catch(() => [])]);
    return NextResponse.json({ mode: 'preview: nothing was sent', digests: weekDigests(team, dedupe(tasks), base).map(d => ({ to: d.to, subject: d.subject, items: d.items })) });
  }
  if (!preview && !jobsHere()) return NextResponse.json(SKIPPED);
  const testTo = String(url.searchParams.get('test_to') || '').trim().toLowerCase();

  const load = async () => {
    const [cal, team] = await Promise.all([reminderRows(), loadTeam({ fresh: true })]);
    const byEmail = Object.fromEntries(team.filter(t => t.email).map(t => [t.email.trim(), t]));
    const seriesLinks = seriesLinksOf(cal);
    const find = await emailBook(); // every teacher and host named on a session gets its reminders
    return { cal, team, byEmail, seriesLinks, find };
  };

  // ---- Preview: nothing is sent or changed ----
  if (preview) {
    const { cal, byEmail, seriesLinks, find } = await load();
    const today = todayET(); const days = [];
    let openTasks = []; try { openTasks = await listTasks({ fresh: true }); } catch {}
    for (let i = 0; i < Math.min(preview, 60); i++) {
      const day = addDays(today, i); const items = [];
      for (const ev of cal) {
        const when = whenFor(ev, day); if (!when) continue;
        const people = recipientsFor(ev, byEmail, find); if (!people.size) continue;
        items.push({ event: ev.title, event_id: ev.id, session_date: ev.date, when, to: [...people].map(([e, p]) => `${e} (${p.role})`), zoom_link: (await joinUrl(ev, seriesLinks, day)) || 'NONE: email will say the link will follow' });
      }
      const slides = slidesDue(cal, await loadTemplates(), byEmail, day, await loadPages({ fresh: false }).catch(() => [])).map(x => ({ event: x.ev.title, event_id: x.ev.id, to: x.email, kind: 'slides request' }));
      const taskMail = taskRemindersFor(openTasks, day).map(r => ({ task: r.task.name, due: r.task.due, to: r.email, when: r.when }));
      // Teacher asks from Workflows (on the tasks as they are today: one done by then won't be emailed)
      // On days after today the log can't know what will have gone by then, so the preview only looks at what is due that day
      const askWords = Object.assign(() => ({}), { base });
      const asks = (await askMailsFor({ tasks: dedupe(openTasks), day, find, byEmail, words: askWords, sent: i ? null : await askSent(find) }))
        .map(m => ({ to: m.email || `NO EMAIL FOR ${m.who}`, subject: m.mail.subject, items: m.items.map(a => `${a.kind}: ${a.task.name}`) }));
      if (items.length || slides.length || taskMail.length || asks.length) days.push({ send_on: day, reminders: items, slide_requests: slides, task_reminders: taskMail, teacher_asks: asks });
    }
    return NextResponse.json({ mode: 'preview: nothing was sent', days });
  }

  // ---- Test: one reminder, to one address, nobody else ----
  if (testTo) {
    const { cal, team, byEmail, seriesLinks, find } = await load();
    if (!team.some(t => t.director && t.email.trim() === testTo)) return NextResponse.json({ error: 'test_to must be a director on the Team tab' }, { status: 403 });
    const ev = cal.find(e => e.id === url.searchParams.get('event'));
    if (!ev) return NextResponse.json({ error: 'event not found; use an event_id from the preview', ids: cal.filter(e => e.date >= todayET()).slice(0, 30).map(e => `${e.id}: ${e.title}`) }, { status: 404 });
    const when = url.searchParams.get('when') || 'tomorrow';
    const real = recipientsFor(ev, byEmail, find);
    const p = real.get(testTo) || { name: byEmail[testTo]?.name || '', role: 'teaching' };
    const link = await joinUrl(ev, seriesLinks);
    let tasks = []; try { tasks = await listTasks({ fresh: true }); } catch {}
    const msg = reminderEmail({ ev, when, p, link, tasks, base, words: (await mailWords(cal))(ev) });
    await sendEmail({ to: testTo, subject: `[TEST] ${msg.subject}`, html: msg.html });
    return NextResponse.json({ mode: 'test: one email sent', sent_to: testTo, subject: `[TEST] ${msg.subject}`, zoom_link: link || 'NONE', real_recipients_for_this_event: [...real.keys()], note: 'Only the test address was emailed.' });
  }

  // ---- The real daily run ----
  const out = { tasks: null, reminders: [], errors: [] };
  // A program's teacher choices: no answer by the reply-by date, or a no, makes the next choice's draft ready (with a task). Nothing is sent.
  try { out.invitations = await (await import('@/lib/ops/invitedrafts')).advanceChains('Daily check'); } catch (e) { out.errors.push('Next teacher choices: ' + e.message); }
  try { out.recurring = await runRecurring(); } catch (e) { out.errors.push('Recurring tasks: ' + e.message); }
  try { out.tasks = await syncTasks(); } catch (e) { out.errors.push('Task sync: ' + e.message); }
  try { out.auto = (await runAutoComplete()).closed.map(c => `${c.task}: ${c.why}`); } catch (e) { out.errors.push('Auto-complete: ' + e.message); }
  if (only === 'sync') return NextResponse.json(out);
  // Circle events for Circle sessions, before reminders so they carry the links. A dry run (report only)
  // until CIRCLE_EVENT_SYNC=live is set in Vercel.
  if (circleConfigured()) {
    try {
      const c = await runCircleSync({ dry: !liveAllowed() });
      out.circle = { mode: c.mode, changes: c.changes, done: c.done, flags: c.flags, not_on_sheet: c.not_on_sheet };
      if (c.done.length) refreshSite(); // the reminders below read the new links
      out.errors.push(...c.errors.map(e => 'Circle: ' + e));
    } catch (e) { out.errors.push('Circle: ' + e.message); }
  }

  // Sessions marked "Zoom: its own meeting" with no link yet (a new Saturday Open Session…) get their meeting, before reminders
  if (!preview) {
    try {
      const z = await fillOwnLinks(await loadCalendar({ fresh: true }), { today: todayET() });
      out.zoom = { made: z.made, failed: z.failed.map(f => `${f.id}: ${zoomTrouble(f.error)}`) };
      if (z.made) refreshSite();
      if (z.failed.length) out.errors.push(`Zoom: ${zoomTrouble(z.failed[0].error)}`);
    } catch (e) { out.errors.push('Zoom: ' + e.message); }
  }

  const { cal, byEmail, seriesLinks, find } = await load();
  const today = todayET();

  // 2) Reminders (in the words edited in Ops, per program and offering)
  const words = await mailWords(cal);
  let tasks = [];
  try { tasks = await listTasks({ fresh: true }); } catch {}
  for (const ev of cal) {
    const when = whenFor(ev, today); if (!when) continue;
    const people = recipientsFor(ev, byEmail, find); if (!people.size) continue;
    const link = await joinUrl(ev, seriesLinks, today);
    const rec = { event_id: ev.id || ev.sched_id, session_date: ev.date, stage: STAGE_OF[when] || when, send_day: today, sent_by: 'daily job' };
    for (const [email, p] of people) {
      try {
        const msg = reminderEmail({ ev, when, p, link, tasks, base, words: words(ev) });
        await sendEmail({ to: email, ...msg });
        out.reminders.push(`${email}: ${ev.title} (${when}${link ? '' : ', no Zoom link'})`);
        await logReminder({ ...rec, email, error: link ? '' : 'Sent without a Zoom link' });
      } catch (e) { out.errors.push(`Reminder ${email}: ${e.message}`); await logReminder({ ...rec, email, ok: false, error: e.message }); }
    }
  }
  // 3) Slides requests, the day after each session
  try {
    for (const x of slidesDue(cal, await loadTemplates({ fresh: true }), byEmail, today, await loadPages().catch(() => []))) {
      try { await sendEmail({ to: x.email, ...slidesEmail({ ...x, words: words(x.ev) }) }); out.reminders.push(`${x.email}: slides request for ${x.ev.title}`); }
      catch (e) { out.errors.push(`Slides ${x.email}: ${e.message}`); }
    }
  } catch (e) { out.errors.push('Slides requests: ' + e.message); }

  // 4) Escalation: one reminder to a task's owners on the day it is 3 days overdue (7+ days shows on the director's Home)
  try {
    const team = await loadTeam();
    const late = dedupe(tasks).filter(t => !t.completed && !needsOwner(t) && t.due === addDays(today, -NUDGE_DAYS));
    for (const t of late) {
      for (const p of ownersOf(t, team)) {
        const what = t.name.replace(/^\[[^\]]+\]\s*/, '');
        try {
          await sendEmail({ to: p.email, subject: `Overdue: ${what.split(' — ')[0]}`,
            html: layout('A task is 3 days overdue', `<p>Hi ${esc(p.name.split(' ')[0])}, <b>${esc(what)}</b> was due ${longDate(t.due)}.</p><p>Tick it off, snooze it, or mark it blocked if you’re waiting on someone.</p>${button(`${base}/ops`, 'Open your dashboard')}`) });
          out.reminders.push(`${p.email}: overdue nudge for ${what}`);
        } catch (e) { out.errors.push(`Nudge ${p.email}: ${e.message}`); }
      }
    }
  } catch (e) { out.errors.push('Overdue nudges: ' + e.message); }

  // 4b) Tasks that email their person (a teacher given a task, or a team member who asked): the day before it's due and on the day
  for (const r of taskRemindersFor(dedupe(tasks), today)) {
    try {
      await sendEmail({ to: r.email, ...taskReminderEmail({ task: r.task, when: r.when, name: byEmail[r.email]?.name || r.task.labels[0] || '', base }) });
      out.reminders.push(`${r.email}: task due ${r.when}: ${r.task.name}`);
    } catch (e) { out.errors.push(`Task reminder ${r.email}: ${e.message}`); }
  }

  // 4c) Teacher asks from Workflows (lib/ops/teacherasks.js): the first email and the deadline email, to the session's own teacher, only while
  // it's not in; a teacher with several waiting (one named late, behind on a few) gets them in one round-up email. Logged, so each goes once.
  try {
    const askWords = Object.assign(ev => words(cal.find(e => e.id === ev.id) || ev), { base });
    for (const m of await askMailsFor({ tasks: dedupe(tasks), day: today, find, byEmail, words: askWords, sent: await askSent(find) })) {
      if (!m.email) { out.errors.push(`Teacher emails: no email address for ${m.who}`); continue; }
      try {
        await sendEmail({ to: m.email, subject: m.mail.subject, html: m.mail.html });
        out.reminders.push(`${m.email}: ${m.mail.subject}`);
        for (const a of m.items) for (const stage of a.stages) await logReminder({ event_id: a.ev.id, session_date: a.ev.date, stage, send_day: today, email: m.email, sent_by: 'daily job' });
      } catch (e) {
        out.errors.push(`Teacher emails ${m.email}: ${e.message}`);
        for (const a of m.items) await logReminder({ event_id: a.ev.id, session_date: a.ev.date, stage: a.stages[0], send_day: today, email: m.email, ok: false, error: e.message, sent_by: 'daily job' });
      }
    }
  } catch (e) { out.errors.push('Teacher emails: ' + e.message); }

  // 5) Course pages that have just gone live: tell their teachers (once)
  try {
    const { loadPages, savePage } = await import('@/lib/teach');
    for (const p of await loadPages()) {
      if (String(p.status).toLowerCase() !== 'published' || p.live_notified_on || !p.slug) continue;
      const to = String(p.teacher_emails || '').split(/[\s,]+/).filter(Boolean);
      for (const email of to) await sendEmail({ to: email, subject: `Your course page is live: ${p.title}`,
        html: layout(`${p.title} is live`, `<p>Your course page is now on the Embodied Philosophy website. Share it freely.</p>${button(`${process.env.SITE_URL || 'https://www.embodiedphilosophy.com'}/courses/${p.slug}`, 'See your page')}`) });
      await savePage(p.offering, { live_notified_on: today });
      out.pagesLive = [...(out.pagesLive || []), p.title];
    }
  } catch (e) { out.errors.push('Course pages: ' + e.message); }

  // 5b) Teacher onboarding reminders: 3 days before, on the day, 3 and 7 days late (TEACHER_ONBOARD_REMINDERS=on to send; otherwise only listed)
  try {
    out.onboardReminders = await runOnboardReminders({ today, base, readiness: await readinessRows(null, [], { weeks: 104 }), invites: await loadInvites({ light: false }),
      team: await loadTeam(), entryOf: entryFor });
    out.errors.push(...out.onboardReminders.errors);
  } catch (e) { out.errors.push('Onboarding reminders: ' + e.message); }

  // 6) The mentee year: reminder emails to mentees (MENTEE_NUDGES=on; `dry` only lists them) and, on Mondays, a few lines for Jacob
  let yearLines = [];
  try { out.menteeNudges = await runNudges({ today }); } catch (e) { out.errors.push('Mentee reminders: ' + e.message); }
  try { yearLines = await mondayLines({ today }); } catch (e) { out.errors.push('Mentee year digest: ' + e.message); }

  // The Circle group chats for this rotation's articulation groups (PAIR_CHATS=on; `dry` only lists them)
  try { out.pairChats = await runPairChats({ today }); } catch (e) { out.errors.push('Pair chats: ' + e.message); }

  // 7) Jacob's overview in Motion (only once tasks live in the dashboard's database); the mentee-year lines ride along, or go in one email if Motion isn't set up
  try { out.motionDigest = await sendMotionDigest({ tasks, team: await loadTeam(), base, extra: yearLines.length ? ['', 'Mentee year', ...yearLines.map(l => `- ${l}`), `Open Mentee year: ${base}/ops/mentorship?view=year`] : [] }); }
  catch (e) { out.errors.push('Motion digest: ' + e.message); }

  // 7) Contractor pay: faculty fees for sessions taught so far go on the Contractor Payables tab
  try { out.payables = await syncPayables({ who: 'daily job' }); } catch (e) { out.errors.push('Payables: ' + e.message); }

  // 8) Mondays: each staff member's week by email ("Needs you"), so nobody has to remember to open the dashboard
  if (new Date(`${today}T12:00:00Z`).getUTCDay() === 1) {
    try {
      for (const d of weekDigests(await loadTeam(), dedupe(tasks), base)) {
        try { await sendEmail({ to: d.to, subject: d.subject, html: d.html }); out.reminders.push(`${d.to}: weekly digest (${d.items.length})`); }
        catch (e) { out.errors.push(`Digest ${d.to}: ${e.message}`); }
      }
    } catch (e) { out.errors.push('Weekly digest: ' + e.message); }
  }
  if (yearLines.length && out.motionDigest?.skipped && !(out.motionDigest.why || '').includes('already')) {
    try { const d = (await loadTeam()).find(m => m.director && m.email); if (d) { await sendEmail({ to: d.email.trim(), subject: 'Mentee year this week', html: layout('Mentee year this week', `<ul>${yearLines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>${button(`${base}/ops/mentorship?view=year`, 'Open Mentee year')}`) }); out.menteeDigest = { emailed: d.email.trim(), lines: yearLines.length }; } }
    catch (e) { out.errors.push('Mentee year email: ' + e.message); }
  } else if (yearLines.length) out.menteeDigest = { inMotionDigest: true, lines: yearLines.length };
  return NextResponse.json(out);
}

// Monday's "your week" email for each staff member with something late or due this week (teachers get their
// own reminders; directors see everything on Today). One email per person, nothing if their week is clear.
function weekDigests(team, tasks, base) {
  const out = [];
  for (const m of team.filter(m => m.email && String(m.type).toLowerCase() !== 'teacher')) {
    const { list } = needsYouFor({ ...m, director: false }, tasks);
    if (!list.length) continue;
    const today = todayET();
    const items = list.map(t => ({ name: t.name.replace(/^\[[^\]]+\]\s*/, ''), due: t.due, late: !!(t.due && t.due < today) }));
    const late = items.filter(i => i.late).length;
    out.push({
      to: m.email, items: items.map(i => `${i.late ? 'LATE ' : ''}${i.due || 'no date'} ${i.name}`),
      subject: `Your week at EP: ${items.length} thing${items.length === 1 ? '' : 's'}${late ? `, ${late} late` : ''}`,
      html: layout(`Your week, ${m.name.split(' ')[0]}`, `<p>Here’s what needs you this week.</p><ul>${items.map(i => `<li>${i.late ? '<b style="color:#A5432A">Late</b> · ' : ''}${esc(i.name)}${i.due ? ` <span style="color:#6E6658">(due ${longDate(i.due)})</span>` : ''}</li>`).join('')}</ul>${button(`${base}/ops`, 'Open Today')}`),
    });
  }
  return out;
}
