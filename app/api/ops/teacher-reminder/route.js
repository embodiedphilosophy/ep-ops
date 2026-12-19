import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { loadTeam } from '@/lib/calendar';
import { listTasks } from '@/lib/ops/taskstore';
import { joinUrlFor, seriesLinksOf } from '@/lib/ops/joinurl';
import { reminderRows, todayET } from '@/lib/events';
import { recipientsFor, whenFor, reminderEmail, linkDraft, customEmail } from '@/lib/ops/teacherreminder';
import { sendEmail } from '@/lib/ops/email';
import { logReminder } from '@/lib/ops/reminderlog';
import { logSettingChange } from '@/lib/ops/store';
import { emailBook } from '@/lib/ops/teacheremails';

// The program page's "Send teachers the link" button: emails one session's join link to that session's teachers now,
// instead of waiting for the next daily reminder. Same rule as the daily job: every teacher and course host named on that
// session, plus any address in its Teacher/Host Emails column. GET ?id=E047 says who would get it, with which link, and the wording to start from (sends nothing);
// POST { id, subject?, message? } sends, with the edited wording when given ({first name} becomes each teacher's first name).
export const dynamic = 'force-dynamic';
const ID = /^E\d{3,}$/;

async function prepare(id) {
  if (!ID.test(String(id))) return { error: 'Unknown session', status: 400 };
  const [cal, team, find] = await Promise.all([reminderRows(), loadTeam({ fresh: true }), emailBook()]);
  const ev = cal.find(e => e.sched_id === id || e.id === id);
  if (!ev) return { error: 'That session isn’t on the Calendar', status: 404 };
  const today = todayET(), end = ev.end_date && ev.end_date > ev.date ? ev.end_date : ev.date;
  if (end < today) return { error: 'That session is already over', status: 400 };
  const byEmail = Object.fromEntries(team.filter(t => t.email).map(t => [t.email.trim(), t]));
  const people = recipientsFor(ev, byEmail, find);
  const link = await joinUrlFor(ev, seriesLinksOf(cal), undefined, today);
  return { ev, people, link, when: whenFor(ev, today) || 'soon' };
}

export async function GET(req) {
  const user = await currentUser();
  if (!canEditEvents(user)) return NextResponse.json({ error: 'Only Jacob, Irene and Floss can send this' }, { status: 403 });
  const p = await prepare(new URL(req.url).searchParams.get('id'));
  if (p.error) return NextResponse.json({ error: p.error }, { status: p.status });
  return NextResponse.json({ to: [...p.people.keys()], link: p.link || '', ...(p.link ? linkDraft(p) : {}) });
}

export async function POST(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  if (!canEditEvents(user)) return NextResponse.json({ error: 'Only Jacob, Irene and Floss can send this' }, { status: 403 });
  const { id, subject = '', message = '' } = await req.json().catch(() => ({}));
  if (String(subject).length > 200 || String(message).length > 5000) return NextResponse.json({ error: 'That email is too long.' }, { status: 400 });
  const edited = String(subject).trim() && String(message).trim();
  try {
    const p = await prepare(id);
    if (p.error) return NextResponse.json({ error: p.error }, { status: p.status });
    if (!p.link) return NextResponse.json({ error: 'Add the Zoom link first: there’s no link to send yet.' }, { status: 400 });
    if (!p.people.size) return NextResponse.json({ error: 'Nobody to send to: none of this session’s teachers has an email on file yet. Add them under People.' }, { status: 400 });
    let tasks = []; try { tasks = await listTasks({ fresh: true }); } catch {}
    const base = process.env.OPS_URL || new URL(req.url).origin, sent = [], failed = [];
    for (const [email, person] of p.people) {
      const msg = edited ? customEmail({ subject, message, p: person, base, title: p.ev.title, ev: p.ev, link: p.link }) : reminderEmail({ ev: p.ev, when: p.when, p: person, link: p.link, tasks, base, linkOnly: true });
      const rec = { event_id: p.ev.id || p.ev.sched_id, session_date: p.ev.date, stage: 'link', send_day: todayET(), email, sent_by: user.name || user.email };
      try { await sendEmail({ to: email, ...msg }); sent.push(email); await logReminder(rec); }
      catch (e) { console.error('Teacher link email failed', email, e.message); failed.push(email); await logReminder({ ...rec, ok: false, error: e.message }); }
    }
    await logSettingChange(user.name || user.email, 'Teacher reminders', id, 'link sent by hand', '', sent.join(', ')).catch(() => {});
    return NextResponse.json({ ok: !failed.length, sent, failed });
  } catch (e) {
    console.error('Teacher link send failed', id, e.message);
    return NextResponse.json({ error: 'Could not send just now. Try again shortly.' }, { status: 502 });
  }
}
