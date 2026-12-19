// The emails a teacher gets around onboarding, built in one place (Dec 19 2026) so that what Ops previews (the onboarding studio ›
// Preview › Emails) is exactly what goes: the invitation (lib/ops/people.js sendOnboardingLink), the welcome when they finish
// (app/api/teach/finish), the signed agreement (lib/ops/faculty.js), and from the daily job the session reminders and slides request
// (lib/ops/teacherreminder.js, whose builders are used here as they are). Pure: words in, { subject, html } out.
import { layout, button, esc } from './email';
import { fillCopy, copyFor } from '../teachcopy-defaults';
import { longDate } from '../dates';
import { reminderEmail, slidesEmail, paras } from './teacherreminder';
import { teacherAskEmail, teacherAskMails } from './teacherasks';

// The invitation: their link to onboarding. test: the "Send me a test" copy for staff.
export function inviteEmail({ first, words, link, base, test = false }) {
  const body = fillCopy(words, 'invite_body', { first });
  return {
    subject: `${test ? '[Test] ' : ''}${fillCopy(words, 'invite_subject', { first })}`,
    html: layout(`Welcome, ${first}`, `${body.split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}${button(link, 'Start onboarding')}
      <p style="color:#6E6658;font-size:13px">The link works for 7 days. After that, sign in at ${esc(base)}/ops/login with this email address and we’ll send a fresh one.</p>`),
    // the plain version, for a copy sent from someone's own Gmail (which also carries the html)
    text: `${body}\n\nStart onboarding: ${link}\n\nThe link works for 7 days. After that, sign in at ${base}/ops/login with this email address and we’ll send a fresh one.`,
  };
}

// The welcome, when they finish onboarding: their sessions and the dashboard button
export function welcomeEmail({ first, offs, words, base }) {
  const list = (offs || []).map(o => `<li><b>${esc(o.title)}</b>, ${esc(longDate(o.start))}${o.time ? ' · ' + esc(o.time) : ''}</li>`).join('');
  return {
    subject: fillCopy(words, 'welcome_mail_subject', { first }),
    html: layout(`Welcome, ${first}`, `${paras(fillCopy(words, 'welcome_mail_body', { first }))}${list ? `<p>You’re on the schedule for:</p><ul>${list}</ul>` : ''}
      ${button(`${base}/ops`, 'Open your dashboard')}`),
  };
}

// The signed General Teaching Agreement, with the link to their copy
export function agreeEmail({ first, words, link }) {
  return {
    subject: fillCopy(words, 'agree_mail_subject', { first }),
    html: layout('Your agreement is signed', `${paras(fillCopy(words, 'agree_mail_body', { first }))}
      ${button(link, 'Your signed agreement')}
      <p style="color:#6E6658;font-size:13px">You’ll also get an invitation from Gusto, our payroll service, to add your payment details. We never see your bank details.</p>`),
  };
}

const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// Every email this teacher will get, in the order they get them, for the preview. data: onboardingData (with the words being edited:
// copy and copyBy, saved or not). → [{ key, label, when, subject, html, sends }], sends: false for one they won't get (shown greyed, with why)
export function onboardingMails(data, { base, name = '' }) {
  const offs = data.offerings || [], first = String(name || data.onFile?.name || data.nameGuess || 'there').split(' ')[0];
  const w = o => copyFor(data.copy, data.copyBy, o ? [o.scope, o.oscope] : []);
  const words = w(offs[0]), out = [];
  const one = offs[0]?.sessions?.[0], o1 = offs[0];
  out.push({ key: 'invite', label: 'Onboarding invitation', when: 'When you press Send', sends: true, ...inviteEmail({ first, words, link: `${base}/teach`, base }) });
  out.push({ key: 'agree', label: 'Signed agreement', when: 'When they sign it in onboarding', sends: data.agreement?.status === 'needed' && !(data.skip || []).includes('agreement'),
    why: data.agreement?.status === 'signed' ? 'They’ve signed already.' : (data.skip || []).includes('agreement') ? 'The agreement step is left out for them.' : 'No agreement for them to sign.',
    ...agreeEmail({ first, words, link: `${base}/invite/…/contract` }) });
  out.push({ key: 'welcome', label: 'Welcome', when: 'When they finish onboarding', sends: !data.onboarded, why: 'They’ve already finished onboarding.', ...welcomeEmail({ first, offs, words, base }) });
  if (one) {
    // A session's reminder as the daily job sends it: the link is shown only where the Teaching space has the Zoom link on
    const ev = { ...one, title: one.title, track: o1.track, date: one.date, time: one.time || o1.time };
    const p = { name: data.onFile?.name || data.nameGuess || name, role: 'teaching' };
    // Steps asked for ahead (Workflows › Email the teacher), for every offering they're on: the ask and the due-day email, as the daily job sends them
    for (const o of offs) {
      const s1 = o.sessions?.[0]; if (!s1) continue;
      const evo = { ...s1, title: s1.title, track: o.track, date: s1.date, time: s1.time || o.time };
      for (const d of (o.deliverables || []).filter(x => x.ask > 0)) {
        const task = { name: d.task, due: addDays(s1.date, d.offset) }, step = { task: d.task, details: d.details };
        const each = o.sessions.length > 1 ? ' (and the same for each session)' : '';
        out.push({ key: `ask-${o.key}-${d.task}`, label: `First email reminder: ${d.task}`, when: `${longDate(addDays(s1.date, -d.ask))}, 8am ET (for ${s1.title})${each}; not sent if it’s already in`, sends: true,
          ...teacherAskEmail({ kind: 'ask', task, ev: evo, step, name: p.name, words: w(o), base }) });
        out.push({ key: `due-${o.key}-${d.task}`, label: `Deadline email: ${d.task}`, when: `${longDate(task.due)}, 8am ET (for ${s1.title})${each}; only if it isn’t in yet`, sends: true,
          ...teacherAskEmail({ kind: 'due', task, ev: evo, step, name: p.name, words: w(o), base }) });
      }
    }
    // If they're added late or fall behind: one email for whatever is waiting (their first two sessions of each such step, the first past due)
    const behind = offs.flatMap(o => (o.deliverables || []).filter(x => x.ask > 0).flatMap(d => (o.sessions || []).slice(0, 2).map((s1, i) =>
      ({ kind: i ? 'ask' : 'late', task: { name: d.task, due: addDays(s1.date, d.offset) }, ev: { ...s1, track: o.track }, step: { task: d.task, details: d.details }, due: addDays(s1.date, d.offset) }))));
    if (behind.length) out.push(behind.length > 1
      ? { key: 'catchup', label: 'Round-up, if they’re behind', when: 'Only if they’re added late or have several waiting the same morning: one email instead of several', sends: true, ...teacherAskMails(behind, { name: p.name, words: w(o1), base })[0] }
      : { key: 'late', label: 'Past due, if they’re added late', when: 'Only if they join after the deadline', sends: true, ...teacherAskMails(behind, { name: p.name, words: w(o1), base })[0] });
    for (const [when, label, off] of [['in one week', 'Reminder: a week before', -7], ['tomorrow', 'Reminder: the day before', -1], ['today', 'Reminder: the day of', 0]])
      out.push({ key: `remind-${off}`, label, when: `${longDate(addDays(one.date, off))}, 8am ET (for ${one.title})`, sends: true, ...reminderEmail({ ev, when, p, link: one.zoom_link || '', tasks: [], base, words: w(o1) }) });
    const slides = offs.some(o => (o.deliverables || []).some(x => x.kind === 'slides'));
    out.push({ key: 'slides', label: 'Slides request', when: `${longDate(addDays(one.date, 1))} (the day after)`, sends: slides, why: 'Nothing asks them for slides.', ...slidesEmail({ ev, name: p.name, words: w(o1) }) });
  }
  return out;
}
