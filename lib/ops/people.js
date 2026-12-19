// Faculty → People: add someone to the Team tab, take them off (active = FALSE: they can no longer sign in, nothing is
// deleted and they can be brought back), and send a teacher their onboarding link. The Team tab decides who can sign
// in and as what (lib/ops/nav.js), so every change goes through store.js (Change Log) and expires the team cache.
import { revalidateTag } from 'next/cache';
import { readPlain, addPlain, updatePlain } from './store';
import { TEAM_TAG } from '../calendar';
import { sign } from './auth';
import { sendEmail, layout, button, esc } from './email';

const TAB = 'Team';
const lower = s => String(s || '').trim().toLowerCase();
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/i;
const off = v => String(v).trim().toUpperCase() === 'FALSE';
// The kinds of person on the Team tab, in words. Directors, the general manager and the project manager can edit
// events and the website, so only a director can give someone one of those.
export const TYPES = [
  { value: 'teacher', label: 'Teacher', note: 'Sees only their own sessions and onboarding' },
  { value: 'contractor', label: 'Contractor', note: 'Staff access; what they can edit comes from their roles' },
  { value: 'marketing', label: 'Marketing', note: 'Staff access, plus email and social with the right roles' },
  { value: 'projects', label: 'Project manager', note: 'Edits events and the website', director: true },
  { value: 'manager', label: 'General manager', note: 'Edits events and the website', director: true },
  { value: 'director', label: 'Director', note: 'Everything, including Finance and Settings', director: true },
];
const expire = () => { try { revalidateTag(TEAM_TAG, { expire: 0 }); } catch { /* outside a request (tests) */ } };

// Everyone on the Team tab, including people who were taken off
export async function teamRows({ light = false } = {}) {
  return (await readPlain(TAB, { light })).rows.filter(r => r.values.email || r.values.name)
    .map(r => ({ row: r.row, ...r.values, email: lower(r.values.email), active: !off(r.values.active) }));
}

export async function addPerson({ name, email, type = 'contractor', roles = '' }, actor) {
  const n = String(name || '').trim().slice(0, 120), e = lower(email), t = TYPES.find(x => x.value === type);
  if (!n) throw new Error('Their name, please');
  if (!EMAIL.test(e)) throw new Error('A valid email address, please');
  if (!t) throw new Error('Pick what kind of person they are');
  if (t.director && !actor.director) throw new Error('Only a director can add a director, general manager or project manager');
  const who = actor.name || actor.email;
  const have = (await teamRows()).find(r => r.email === e);
  if (have?.active) throw new Error(`${have.name || e} is already on the team`);
  const r = String(roles || '').split(',').map(s => s.trim()).filter(Boolean).join(', ').slice(0, 200) || t.label;
  if (have) await updatePlain(TAB, have.row, { name: n, type: t.value, roles: r, active: 'TRUE' }, { before: { active: have.active ? 'TRUE' : 'FALSE' }, who });
  else await addPlain(TAB, { name: n, email: e, type: t.value, roles: r, active: 'TRUE', notes: `Added in Ops by ${who}` }, { who });
  expire();
  return { name: n, email: e, type: t.value, back: !!have };
}

export async function setActive(email, on, actor) {
  const e = lower(email), rows = await teamRows(), p = rows.find(r => r.email === e);
  if (!p) throw new Error('That person isn’t on the Team tab');
  if (!on) {
    if (e === lower(actor.email)) throw new Error('You can’t take yourself off the team');
    if (String(p.type).toLowerCase() === 'director' && !actor.director) throw new Error('Only a director can take a director off the team');
    if (String(p.type).toLowerCase() === 'director' && rows.filter(r => r.active && String(r.type).toLowerCase() === 'director').length < 2) throw new Error('There has to be at least one director');
  }
  await updatePlain(TAB, p.row, { active: on ? 'TRUE' : 'FALSE' }, { before: { active: p.active ? 'TRUE' : 'FALSE' }, who: actor.name || actor.email });
  expire();
  return p;
}

// Staff (anyone who isn't a teacher): a welcome email with a sign-in link to Ops, good for a week
export async function sendWelcomeLink({ name, email, roles }, base) {
  if (!process.env.RESEND_API_KEY) return { sent: false, why: 'Email isn’t set up here.' };
  const e = lower(email), first = String(name || '').trim().split(' ')[0] || 'there';
  // A test (Teacher Outreach → Send me a test) goes to the staff member, with a link that opens the tried-as preview instead of signing anyone in
  const link = given || `${base}/api/ops/verify?token=${encodeURIComponent(sign({ email: e, purpose: 'login', next: '/ops' }, 7 * 24 * 3600))}`;
  const role = String(roles || '').trim();
  try {
    await sendEmail({ to: e, subject: 'Welcome to the Embodied Philosophy team dashboard', html: layout(`Welcome, ${esc(first)}`,
      `<p>You’ve been added to Ops, the Embodied Philosophy team dashboard${role ? `, as ${esc(role)}` : ''}. It’s where the team keeps programmes, tasks, people and the week ahead in one place.</p>
      <p>The button below signs you straight in. There’s no password: whenever you need to sign in again, go to ${esc(base)}/ops/login, enter this email address, and we’ll send you a fresh link.</p>
      ${button(link, 'Open the dashboard')}
      <p style="color:#6E6658;font-size:13px">This link works for 7 days. If you weren’t expecting this, you can ignore it.</p>`) });
    return { sent: true };
  } catch (err) { console.error('Welcome link failed', err.message); return { sent: false, why: 'The email couldn’t be sent just now.' }; }
}

// A sign-in link that lands on teacher onboarding, good for a week (the everyday sign-in link lasts 30 minutes)
// from: a sender from inviteSenders() (Dec 19 2026): the team mailbox, or Jacob's or Floss's own Gmail, so it lands in their Sent folder and the
// teacher's reply comes back to them, in the same Gmail conversation (prior: { threadId, inReplyTo }), where Ops picks it up. Without one (or
// without the mailbox set up) it goes from EP Admin through Resend, with replies to team@. → { sent, why?, gmail?: { id, threadId, ref, box }, mail }
export async function sendOnboardingLink({ name, email, scope = '' }, base, { to = '', link: given = '', from = null, prior = {} } = {}) {
  const viaGmail = !!from && !to && (await import('./gmail')).gmailConfigured();
  if (!viaGmail && !process.env.RESEND_API_KEY) return { sent: false, why: 'Email isn’t set up here.' };
  const e = lower(email), first = String(name || '').trim().split(' ')[0] || 'there';
  // The words are edited in Ops → Teacher Outreach → onboarding
  const { loadCopy } = await import('../teachcopy'), copy = await loadCopy({ scope }).catch(() => ({}));
  // A test (Send me a test) goes to the staff member, with a link that opens the tried-as preview instead of signing anyone in
  const link = given || `${base}/api/ops/verify?token=${encodeURIComponent(sign({ email: e, purpose: 'login', next: '/teach' }, 7 * 24 * 3600))}`;
  const { inviteEmail } = await import('./onboardmails'), m = inviteEmail({ first, words: copy, link, base, test: !!to });
  try {
    if (viaGmail) {
      const g = await import('./gmail'), dest = process.env.INBOX_TEST_TO || e, msg = { to: dest, subject: m.subject, text: m.text, html: m.html, threadId: prior.threadId || '', inReplyTo: prior.inReplyTo || '' };
      const r = from.team ? await g.sendAsTeam({ ...msg, name: from.name }) : await g.sendAs({ ...msg, from: from.email, name: from.name });
      return { sent: true, mail: m, gmail: { ...r, box: from.team ? 'team' : from.email } };
    }
    await sendEmail({ to: to || e, subject: m.subject, html: m.html });
    return { sent: true, mail: m };
  } catch (err) { console.error('Onboarding link failed', err.message); return { sent: false, why: 'The email couldn’t be sent just now.' }; }
}
