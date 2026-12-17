// Teacher onboarding reminders (Program Design › Step 3, shown in each Teacher Outreach thread). For every teacher who said yes to a program,
// each step still open gets four emails around its due date: 3 days before, on the day, 3 days late (a copy goes to Floss), 7 days late (to
// Floss and Jake, asking what to do). Only on the exact day, so switching this on never sends a backlog. The daily job runs it; it only SENDS
// when TEACHER_ONBOARD_REMINDERS=on, otherwise it just lists what it would send. Each email is logged so it goes out once.
import { addDays, planOf } from './plan';
import { stepsOf } from './onboarding';
import { layout, button, esc, sendEmail } from './email';
import { longDate } from '../dates';
import { logOnboard, onboardSent, reminderLogAvailable } from './reminderlog';

export const onboardLive = () => String(process.env.TEACHER_ONBOARD_REMINDERS || '').toLowerCase() === 'on';
export const STAGES = [['before', -3, '3 days before it’s due'], ['due', 0, 'On the due date'], ['late3', 3, '3 days late · copies Floss'], ['late7', 7, '7 days late · asks Floss or Jake what to do']];
const low = s => String(s || '').trim().toLowerCase();

// Who gets what today. people: [{ invite, series, title, steps }]; team: the Team tab. Pure.
export function dueToday({ people, team, today }) {
  const floss = team.find(m => /^floss\b/i.test(m.name) && m.email)?.email || '', jake = team.find(m => m.director && /^(jacob|jake)\b/i.test(m.name) && m.email)?.email || team.find(m => m.director && m.email)?.email || '';
  const items = [], skipped = [];
  for (const p of people) for (const s of p.steps) {
    if (s.kind !== 'open') continue;
    for (const [stage, off] of STAGES) {
      if (addDays(s.due, off) !== today) continue;
      const to = stage === 'late7' ? [floss, jake].filter(Boolean).filter((e, i, a) => a.indexOf(e) === i) : [p.invite.email].filter(Boolean);
      const copy = stage === 'late3' && floss ? [floss] : [];
      if (!to.length) { skipped.push(`${p.invite.name}: ${s.title} (${stage}): nobody to send to`); continue; }
      items.push({ key: `inv:${p.invite.id}:${s.key}`, stage, step: s, invite: p.invite, title: p.title, to, copy });
    }
  }
  return { items, skipped };
}

export function emailFor(it, base) {
  const first = String(it.invite.name || '').split(' ')[0] || 'there', due = longDate(it.step.due), mins = it.step.mins, step = esc(it.step.title), title = esc(it.title);
  const mine = `${base}/teach`, thread = `${base}/ops/teachers?view=invitations&e=${encodeURIComponent(it.invite.email)}`;
  if (it.stage === 'before') return { subject: `Coming up: ${it.step.title}`, html: layout('A step is coming up', `<p>Hi ${esc(first)}, a quick note that “${step}” for <b>${title}</b> is due on ${esc(due)}. It takes about ${mins} minutes.</p>${button(mine, 'Open your steps')}`) };
  if (it.stage === 'due') return { subject: `Due today: ${it.step.title}`, html: layout('A step is due today', `<p>Hi ${esc(first)}, “${step}” for <b>${title}</b> is due today. It takes about ${mins} minutes.</p>${button(mine, 'Finish this step')}`) };
  if (it.stage === 'late3') return { subject: 'Your course page is waiting on one thing', html: layout('Your course page is waiting on one thing', `<p>Hi ${esc(first)},</p><p>The step “${step}” was due on ${esc(due)}. It’s what we build your landing page and promotion from, so everything after it is waiting.</p><p>It takes about ${mins} minutes.</p>${button(mine, 'Finish this step')}`) };
  return { subject: `${it.invite.name} is a week late: ${it.step.title}`, html: layout('A teacher step is a week late', `<p>${esc(it.invite.name)}’s step “${step}” for <b>${title}</b> was due on ${esc(due)}, a week ago. We have already reminded them twice. Please decide what to do: nudge them yourself, offer to draft it from their notes, or move the date.</p>${button(thread, 'Open the conversation')}`) };
}

// The daily job's part. Returns what it found; only sends when switched on (and the log database is there, so nothing can go twice).
export async function runOnboardReminders({ today, base, readiness, invites, team, entryOf }) {
  const out = { live: onboardLive(), due: [], sent: [], skipped: [], errors: [] };
  const people = [];
  for (const inv of invites) {
    if (inv.source === 'onboarding' || !['accepted', 'signed'].includes(inv.status) || !/^series:/.test(inv.offering || '')) continue;
    const series = String(inv.offering).slice(7), r = readiness.find(x => x.key === series || x.program === series);
    if (!r) continue;
    const entry = await entryOf(series).catch(() => null), all = r.events || [];
    const plan = planOf(all);
    if (!plan) continue;
    const mods = [...all].filter(e => e.sched_id).map(e => ({ title: e.module_title || '' }));
    people.push({ invite: inv, series, title: r.title || inv.offering_title, steps: stepsOf({ invite: inv, checks: r.checks, mods, launch: plan.launch, saved: entry?.onboard_due || {}, made: entry?.made_by || {}, today }) });
  }
  const { items, skipped } = dueToday({ people, team, today });
  out.skipped = skipped;
  out.due = items.map(i => `${i.invite.name}: ${i.step.title} (${i.stage}) → ${i.to.join(', ')}`);
  if (!out.live || !items.length) return out;
  if (!reminderLogAvailable()) { out.errors.push('Not sent: the reminder log (database) isn’t connected, so nothing could be kept from going twice'); return out; }
  const done = new Set((await onboardSent('inv:').catch(() => [])).map(r => `${r.key}|${r.stage}|${r.email}`));
  for (const it of items) {
    const msg = emailFor(it, base);
    for (const email of [...it.to, ...it.copy]) {
      const id = `${it.key}|${it.stage}|${email.toLowerCase()}`;
      if (done.has(id)) continue;
      const isCopy = it.copy.includes(email);
      try {
        await sendEmail({ to: email, subject: isCopy ? `Copy: ${msg.subject}` : msg.subject, html: msg.html });
        await logOnboard({ key: it.key, stage: it.stage, email, send_day: today });
        out.sent.push(`${email}: ${it.step.title} (${it.stage})`);
      } catch (e) { out.errors.push(`Onboarding reminder ${email}: ${e.message}`); await logOnboard({ key: it.key, stage: it.stage, email, send_day: today, ok: false, error: e.message }).catch(() => {}); }
    }
  }
  return out;
}
