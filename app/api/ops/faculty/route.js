import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { createInvite, askTeacher, offerInvite, resendInvite, cancelInvite, loadTemplates, fillContract, offeringFor, KINDS, FEE_UNITS } from '@/lib/ops/faculty';
import { ConflictError, readPlain, addPlain, createTab } from '@/lib/ops/store';
import { addPerson, setActive, sendOnboardingLink, sendWelcomeLink, teamRows } from '@/lib/ops/people';
import { emailBook } from '@/lib/ops/teacheremails';

export const dynamic = 'force-dynamic';
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/i;

// POST { action: 'ask', name, email, offering, from?, subject, body }  (from: blank for team@, or Jacob's or Floss's address)  → the informal first email from the team mailbox; the conversation starts 'asked'
//      { action: 'offer', id, name, email, offering, kind, title?, fee?, fee_unit, message?, template?, terms? }  → that conversation's formal invitation (Yes / Not this time)
//      { action: 'create', name, email, kind, offering, title?, fee?, fee_unit, message?, template?, terms? }  (both at once, as Faculty planning does; no template: no agreement to sign)
//      { action: 'addContact', name, email, note? }  → a teacher into the address book by hand (lib/ops/teachercontacts.js)
//      { action: 'addPerson', name, email, type, roles?, onboard? } | { action: 'removePerson' | 'restorePerson', email } | { action: 'onboardingLink' | 'welcomeLink', name, email }
//      { action: 'preview', …same }  → the contract as the teacher will read it (nothing saved or sent)
//      { action: 'resend' | 'cancel', id }
// The onboarding sends, as People › Onboarding records them ("sent 9 Dec"); best effort
async function noteSent(email, name, who) {
  try {
    if (!(await readPlain('Onboarding Sends').catch(() => null))) await createTab('Onboarding Sends', ['email', 'name', 'sent_at', 'sent_by'], [], { who });
    await addPlain('Onboarding Sends', { email, name, sent_at: new Date().toISOString(), sent_by: who }, { who });
  } catch (e) { console.error('Recording the onboarding send failed', e.message); }
}

export async function POST(req) {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can invite faculty', 403);
  const b = await req.json().catch(() => ({}));
  const who = user.name || user.email;
  const base = process.env.OPS_URL || new URL(req.url).origin;
  try {
    // Drafts made from a program's choices (Program Design › Teachers): save the edits, or send it
    if (b.action === 'draft-save') { const inv = await (await import('@/lib/ops/invitedrafts')).saveDraft(String(b.id || ''), b, who); return NextResponse.json({ ok: true, id: inv.id, message: 'Saved' }); }
    if (b.action === 'draft-send') { const inv = await (await import('@/lib/ops/invitedrafts')).sendDraft(String(b.id || ''), b, who, base); return NextResponse.json({ ok: true, id: inv.id, email_status: inv.email_status, reply_by: inv.reply_by }); }
    if (b.action === 'resend') return NextResponse.json({ ok: true, ...(await resendInvite(b.id, who, base)) });
    if (b.action === 'cancel') { await cancelInvite(b.id, who); return NextResponse.json({ ok: true }); }
    // The address book: a new teacher by name and email, before they've taught or been asked (Teacher Contacts tab)
    if (b.action === 'addContact') { const c = await (await import('@/lib/ops/teachercontacts')).addContact({ name: b.name, email: b.email, note: b.note }, who); return NextResponse.json({ ok: true, ...c, message: c.added ? `${c.name} is in the address book` : `${c.email} was already in the address book` }); }
    // People (the Team tab): add, take off, bring back, and a teacher's onboarding link
    if (b.action === 'addPerson') {
      const p = await addPerson({ name: b.name, email: b.email, type: b.type, roles: b.roles }, user);
      const teacher = p.type === 'teacher', what = teacher ? 'onboarding link' : 'welcome email';
      const mail = b.onboard ? await (teacher ? sendOnboardingLink(p, base) : sendWelcomeLink({ ...p, roles: b.roles }, base)) : null;
      if (mail?.sent && teacher) await noteSent(p.email, p.name, who);
      return NextResponse.json({ ok: true, message: `${p.name} is ${p.back ? 'back' : 'added'}.${mail ? (mail.sent ? ` Their ${what} is on its way.` : ` The ${what} wasn’t sent: ${mail.why}`) : ''}` });
    }
    if (b.action === 'welcomeLink') {
      const mail = await sendWelcomeLink({ name: b.name, email: b.email, roles: b.roles }, base);
      return mail.sent ? NextResponse.json({ ok: true, message: `Welcome email sent to ${b.email}.` }) : fail(mail.why);
    }
    if (b.action === 'removePerson' || b.action === 'restorePerson') {
      const p = await setActive(b.email, b.action === 'restorePerson', user);
      return NextResponse.json({ ok: true, message: b.action === 'restorePerson' ? `${p.name} is back on the team.` : `${p.name} is off the team and can no longer sign in. Nothing was deleted.` });
    }
    // Programs › Faculty: send the onboarding email to a name already on a session (their address from the email book).
    // Someone not yet on the Team tab is added there as a teacher first, so the link lets them in.
    if (b.action === 'onboardName') {
      const name = String(b.name || '').trim();
      if (!name) return fail('Whose onboarding?');
      const email = (await emailBook())(name);
      if (!email) return NextResponse.json({ error: `There’s no email address for ${name} yet. Add it here and we’ll set them up and send the onboarding email.`, noEmail: true }, { status: 400 });
      const team = (await teamRows()).find(r => r.email === email);
      if (team?.active && String(team.type).toLowerCase() !== 'teacher') return fail(`${team.name || name} is on the staff, so there’s no teacher onboarding to send.`);
      if (!team?.active) await addPerson({ name, email, type: 'teacher' }, user);
      const mail = await sendOnboardingLink({ name, email }, base);
      if (!mail.sent) return fail(`The onboarding email wasn’t sent: ${mail.why}`);
      await noteSent(email, name, who);
      return NextResponse.json({ ok: true, message: `Onboarding email sent to ${name} (${email}).` });
    }
    if (b.action === 'onboardingLink') {
      const mail = await sendOnboardingLink({ name: b.name, email: b.email }, base);
      return mail.sent ? NextResponse.json({ ok: true, message: `Onboarding link sent to ${b.email}.` }) : fail(mail.why);
    }
    // Already agreed by email or in person: record the yes and put them on the sessions; nothing is sent (lib/ops/faculty.js agreedElsewhere)
    if (b.action === 'agreed') {
      const name = String(b.name || '').trim(), email = String(b.email || '').trim().toLowerCase();
      if (!name) return fail('Their name, please');
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const inv = await (await import('@/lib/ops/faculty')).agreedElsewhere({ name, email, offering: b.offering, fee: b.fee, fee_unit: b.fee_unit }, who);
      return NextResponse.json({ ok: true, id: inv.id, message: `${name} is on the session${String(inv.dates).includes(',') ? 's' : ''}. Nothing was sent to them.` });
    }
    if (b.action === 'ask') {
      const name = String(b.name || '').trim(), email = String(b.email || '').trim().toLowerCase();
      if (!name) return fail('Their name, please');
      if (!EMAIL.test(email)) return fail('A valid email address, please');
      const inv = await askTeacher({ name, email, offering: b.offering, from: b.from, subject: String(b.subject || '').slice(0, 200), body: String(b.body || '').slice(0, 8000) }, who);
      return NextResponse.json({ ok: true, id: inv.id, email_status: inv.email_status });
    }
    const f = {
      name: String(b.name || '').trim(), email: String(b.email || '').trim().toLowerCase(), kind: b.kind, offering: b.offering,
      title: String(b.title || '').trim().slice(0, 160), fee: String(b.fee || '').replace(/[^0-9.]/g, ''), fee_unit: b.fee_unit || 'session',
      message: String(b.message || '').trim().slice(0, 3000), template: b.template, terms: String(b.terms || '').trim().slice(0, 6000),
    };
    if (!f.name) return fail('Their name, please');
    if (!EMAIL.test(f.email)) return fail('A valid email address, please');
    if (!KINDS.includes(f.kind)) return fail('Pick what kind of teaching it is');
    if (!FEE_UNITS.some(u => u.value === f.fee_unit)) return fail('Per session or for the whole offering?');
    if (b.action === 'preview') {
      const off = await offeringFor(f.offering);
      const tpl = (await loadTemplates()).find(t => t.name === f.template);
      if (!off) return fail('Pick what you are inviting them to');
      if (!tpl) return NextResponse.json({ ok: true, text: 'No agreement: they accept the invitation, and are then put on the sessions and sent their onboarding link.' });
      return NextResponse.json({ ok: true, text: fillContract(tpl.body, { ...f, offering_title: f.title || off.title, dates: off.dates.join(', ') }) });
    }
    if (b.action === 'offer') {
      const inv = await offerInvite(String(b.id || ''), f, who, base);
      return NextResponse.json({ ok: true, id: inv.id, link: inv.link, email_status: inv.email_status });
    }
    if (b.action === 'create') {
      const inv = await createInvite(f, who, base);
      return NextResponse.json({ ok: true, id: inv.id, link: inv.link, email_status: inv.email_status });
    }
    return fail('Unknown action');
  } catch (e) {
    if (e instanceof ConflictError) return fail('Someone else changed this invitation. Reload and try again.', 409);
    console.error('Faculty action failed', b.action, e.message);
    return fail(/^Sheets|^Google/.test(e.message) ? 'Could not save. Try again shortly.' : e.message, 502);
  }
}
