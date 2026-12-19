// The teacher reminder email, shared by the daily job (a week before, the day before, the day of) and the
// program page's "Send teachers the link" button (app/api/ops/teacher-reminder), so both always send the same thing.
import { addDays, eventIdFromTag } from './tasks';
import { layout, button, esc } from './email';
import { inCircle } from './joinurl';
import { emailsOf } from '../events';
import { longDate } from '../dates';
import { DEFAULTS, fillCopy, copyFor, scopesOf } from '../teachcopy-defaults';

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

// The words of the teacher emails, as edited in Ops (the onboarding editor › emails; Dec 18 2026): for a session, the general wording with its
// program's and its offering's own on top. Load once per run, then words(ev) for each session.
// A session inside a larger program (Meditation Resolution 2027) takes the program's words, then the talk's own.
export async function mailWords(cal = null) {
  const { loadAllCopy } = await import('../teachcopy'), { wholes } = await import('../teach');
  const { copy, by } = await loadAllCopy().catch(() => ({ copy: DEFAULTS, by: {} }));
  const wholeOf = wholes(cal || await (await import('../calendar')).loadCalendar().catch(() => []));
  return ev => { const whole = wholeOf(ev); return copyFor(copy, by, scopesOf({ program: ev.program, track: ev.track, key: ev.series || ev.id, series: ev.series, whole, talk_id: whole ? (ev.sched_id || ev.id) : '' })); };
}
// Plain words as email paragraphs (links made clickable)
export const paras = text => String(text || '').split(/\n{2,}/).map(par => `<p>${esc(par).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>')}</p>`).join('');

// The way in (Dec 19 2026, Jake: "a button that takes them directly to zoom to teach, not just the dashboard"): a button straight to the
// Zoom (or Circle) room, the link written out under it for mail apps that hide buttons; the dashboard is a quieter link after it
export const joinButton = (ev, link) => `${button(link, inCircle(ev) ? 'Join in Circle to teach' : 'Join Zoom to teach')}
      <p style="font-size:13px;color:#555">Or paste this link: <a href="${esc(link)}">${esc(link)}</a></p>`;
const dashLink = (p, base) => p.name ? `<p style="font-size:13px"><a href="${esc(`${base}/ops`)}">Open your dashboard</a> for everything else.</p>` : '';

// linkOnly: sent by hand from the program page once the link is set, so the subject leads with the link. words: mailWords()(ev), else the defaults
export function reminderEmail({ ev, when, p, link, tasks, base, linkOnly = false, words = DEFAULTS }) {
  const open = p.name ? tasks.filter(t => !t.completed && eventIdFromTag(t.description) === ev.id && t.labels.includes(p.name)) : [];
  const todo = open.length ? `<p><b>Still to send:</b></p><ul>${open.map(t => `<li>${esc(t.name.split(' — ')[0])} (due ${longDate(t.due)})</li>`).join('')}</ul>` : '';
  const first = p.name ? p.name.split(' ')[0] : '';
  const whenWords = when === 'today' ? 'today' : when === 'tomorrow' ? 'tomorrow' : `on ${longDate(ev.date)}`;
  const on = `${when === 'today' ? 'today' : `on ${longDate(ev.date)}`}${ev.time ? ` at ${ev.time}` : ''}`;
  const vars = { first: first || 'there', role: p.role, title: ev.title, when, on };
  const intro = linkOnly ? `<p>${first ? `Hi ${esc(first)}` : 'Hello'}, here is the link for <b>${esc(ev.title)}</b> ${esc(on)}.</p>`
    : paras(fillCopy(words, 'remind_body', vars).replace(/^Hi there,/, 'Hello,'));
  return {
    subject: linkOnly ? `Your ${inCircle(ev) ? 'Circle' : 'Zoom'} link for ${ev.title} ${whenWords}` : fillCopy(words, 'remind_subject', vars).replace(/\s{2,}/g, ' ').trim(),
    html: layout(`${ev.title}: ${linkOnly ? whenWords : when}`, `${intro}
      ${link ? joinButton(ev, link) : `<p>The ${inCircle(ev) ? 'Circle event' : 'Zoom'} link will follow from the team.</p>`}
      ${!linkOnly && ['tomorrow', 'today'].includes(when) ? zoomTips(words) : ''}
      ${todo}${dashLink(p, base)}`),
  };
}

// The day before and the day of (Dec 19 2026, Jake): a reminder of the best practices for their Zoom space, in the same words as onboarding's
// Teaching space step (edited in Ops: onboarding editor › Teaching space)
export function zoomTips(words = DEFAULTS) {
  const items = [1, 2, 3, 4].map(n => [fillCopy(words, `zoom_tip_${n}_title`), fillCopy(words, `zoom_tip_${n}_body`)]).filter(([t, b]) => t || b);
  if (!items.length) return '';
  return `<div style="margin:20px 0;padding:14px 16px;background:#FAF5EB;border:1px solid #E5DCCB">
    <p style="margin:0 0 6px;font-weight:600">${esc(fillCopy(words, 'remind_tips_title'))}</p>
    <ul style="margin:0;padding-left:18px">${items.map(([t, b]) => `<li style="margin:6px 0"><b>${esc(t)}.</b> ${esc(b)}</li>`).join('')}</ul></div>`;
}

// The slides request, the day after a session (the daily job), in the words edited in Ops
export function slidesEmail({ ev, name, words = DEFAULTS }) {
  const vars = { first: name ? name.split(' ')[0] : 'there', title: ev.title };
  return { subject: fillCopy(words, 'slides_subject', vars), html: layout(`Thank you for teaching ${ev.title}`, paras(fillCopy(words, 'slides_body', vars).replace(/^Hi there,/, 'Hello,'))) };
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
export function customEmail({ subject, message, p, base, title, ev = null, link = '' }) {
  const first = p.name ? p.name.split(' ')[0] : '';
  const text = String(message).replace(/\{first name\}/gi, first || 'there').replace(/^Hi there,/, 'Hello,');
  const html = text.split(/\n{2,}/).map(par => `<p>${esc(par).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>')}</p>`).join('');
  return { subject: String(subject).replace(/\{first name\}/gi, first || '').replace(/\s{2,}/g, ' ').trim(), html: layout(title, html + (link && ev ? joinButton(ev, link) : '') + dashLink(p, base)) };
}
