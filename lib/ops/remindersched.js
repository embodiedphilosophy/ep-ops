// Teacher reminders, as the Teacher Outreach pop-up shows them (18 Dec 2026, was its own page, app/ops/teachers/RemindersView.js).
// Two lists from the same reads the daily job uses (the Master Schedule rows, the Team tab, each session's Teacher/Host Emails) and the
// reminder log (lib/ops/reminderlog.js, written by the daily job and "Send teachers the link"):
//   scheduled: for each confirmed teacher (someone the session's reminders go to), their sessions in the next six weeks and when each of
//              the three reminders goes out on its own (a week before, the day before, the day of, from the daily job at 8:00 ET), or that
//              it already went; plus the sessions nobody gets a reminder for (no teacher email).
//   recent:    the last two weeks' reminders, newest first: sent, sent with a note, didn't send (the reason), or missed (due, never sent).
// Reads only; sends nothing.
import { loadTeam } from '@/lib/calendar';
import { reminderRows } from '@/lib/events';
import { recipientsFor } from '@/lib/ops/teacherreminder';
import { emailBook } from '@/lib/ops/teacheremails';
import { remindersBetween, reminderLogAvailable, LOG_START } from '@/lib/ops/reminderlog';

export const STAGES = [['week', 'A week before', -7], ['day', 'The day before', -1], ['today', 'The day of', 0]];
const LABEL = { ...Object.fromEntries(STAGES.map(([k, l]) => [k, l])), link: 'Link sent by hand' };
export const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const AHEAD = 42, BACK = 14;

// rows: Master Schedule rows; team: the Team tab; log: reminder records (null when the log can't be read); find: the teacher email book
export function buildReminders({ rows, team, log, find = null, today }) {
  const byEmail = Object.fromEntries((team || []).filter(t => t.email).map(t => [t.email.trim(), t]));
  const logged = Array.isArray(log), recs = log || [];
  const live = (rows || []).filter(ev => ev.date && !/cancel/i.test(String(ev.status || '')));
  const idOf = ev => ev.id || ev.sched_id;
  const sessionOf = new Map(live.map(ev => [`${idOf(ev)}|${ev.date}`, ev]));

  // Scheduled: per teacher, their sessions from today to six weeks ahead
  const teachers = new Map(), noEmail = [];
  for (const ev of live.filter(e => e.date >= today && e.date <= addDays(today, AHEAD)).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))) {
    const people = [...recipientsFor(ev, byEmail, find)];
    if (!people.length) { noEmail.push({ id: idOf(ev), title: ev.title, date: ev.date, time: ev.time || '' }); continue; }
    for (const [email, p] of people) {
      if (!teachers.has(email)) teachers.set(email, { email, name: p.name || email, sessions: [] });
      const mine = recs.filter(r => r.event_id === idOf(ev) && r.session_date === ev.date && r.email === email);
      teachers.get(email).sessions.push({
        id: idOf(ev), title: ev.title, date: ev.date, time: ev.time || '', role: p.role,
        stages: STAGES.map(([k, label, off]) => {
          const due = addDays(ev.date, off), ok = mine.find(r => r.stage === k && r.ok), bad = mine.find(r => r.stage === k && !r.ok);
          const state = ok ? 'sent' : bad ? 'failed' : due > today ? 'scheduled' : due === today ? 'today' : (!logged || due < LOG_START) ? 'unknown' : 'missed';
          return { k, label, due, state, at: ok?.sent_at || bad?.sent_at || '', error: (ok || bad)?.error || '' };
        }),
      });
    }
  }
  const scheduled = [...teachers.values()].sort((a, b) => a.sessions[0].date.localeCompare(b.sessions[0].date) || a.name.localeCompare(b.name));

  // Recent: what the log says went (or didn't) in the last two weeks, plus reminders that were due and never sent
  const from = addDays(today, -BACK);
  const recent = recs.filter(r => String(r.sent_at).slice(0, 10) >= from).map(r => {
    const ev = sessionOf.get(`${r.event_id}|${r.session_date}`);
    const nameOf = email => (ev ? new Map(recipientsFor(ev, byEmail, find)).get(email)?.name : '') || byEmail[email]?.name || '';
    return { when: r.sent_at, ok: !!r.ok, note: r.ok ? r.error || '' : r.error || 'the email failed', state: r.ok ? 'sent' : 'failed',
      stage: LABEL[r.stage] || (/^ask:/.test(r.stage) ? 'First email reminder' : /^due:/.test(r.stage) ? 'Deadline email' : r.stage), email: r.email, name: nameOf(r.email), title: ev?.title || r.event_id, date: r.session_date, id: r.event_id };
  });
  if (logged) for (const ev of live.filter(e => e.date >= from && e.date <= addDays(today, 7))) {
    for (const [email, p] of recipientsFor(ev, byEmail, find)) for (const [k, label, off] of STAGES) {
      const due = addDays(ev.date, off);
      if (due >= today || due < from || due < LOG_START) continue;
      if (recs.some(r => r.event_id === idOf(ev) && r.session_date === ev.date && r.email === email && r.stage === k)) continue;
      recent.push({ when: `${due}T13:00:00.000Z`, ok: false, note: 'due, but never sent', state: 'missed', stage: label, email, name: p.name || '', title: ev.title, date: ev.date, id: idOf(ev) });
    }
  }
  recent.sort((a, b) => b.when.localeCompare(a.when));
  return { scheduled, noEmail, recent, logged, sent: recent.filter(r => r.ok).length, failed: recent.filter(r => !r.ok).length };
}

export async function loadReminders(today) {
  const [rows, team, log, find] = await Promise.all([
    reminderRows().catch(() => null), loadTeam().catch(() => []),
    reminderLogAvailable() ? remindersBetween(addDays(today, -BACK - 1), addDays(today, AHEAD)).catch(() => null) : null,
    emailBook().catch(() => null)]);
  return { ...buildReminders({ rows, team, log, find, today }), calOk: !!rows };
}
