// The invitation inbox's storage: one dashboard-owned tab, "Inbox Messages", on EP-Programming-Calendar (written through store.js, so it is
// conflict-checked and logged). A row is a reply we sent (out), one they sent (in), a private team note (note), a saved draft, or a setting of
// the thread (state: assign / archive). The invitation itself is never copied here: it is read from Faculty Invitations.
import crypto from 'crypto';
import { readPlain, addPlain, createTab, ensureColumns } from './store';
import { sendEmail, layout, esc } from './email';
import { gmailConfigured, sendAsTeam, recentInbound } from './gmail';

export const TAB = 'Inbox Messages';
export const COLS = ['id', 'thread', 'at', 'dir', 'author', 'to', 'body', 'via', 'ext_id', 'ref', 'gthread'];
async function ensureTab() { try { await readPlain(TAB, { light: false }); } catch { await createTab(TAB, COLS); return; } await ensureColumns(TAB, COLS); }
export async function loadMessages({ light = true } = {}) { try { return (await readPlain(TAB, { light })).rows.map(r => r.values).filter(r => r.id); } catch { return []; } }
export async function addMessage(m, who) {
  await ensureTab();
  const row = { id: 'M' + crypto.randomBytes(4).toString('hex'), at: new Date().toISOString(), via: '', to: '', ...m };
  await addPlain(TAB, row, { who }); return row;
}
// Send a reply to the teacher. With the team mailbox connected it goes out as team@ (in Gmail's Sent folder, in the teacher's conversation); otherwise
// through the Resend sender. INBOX_TEST_TO sends every reply to one test address instead (nothing reaches a real teacher while it is set).
// Without any email set up the reply is still kept on the thread and marked as not sent, so nothing is lost.
// subject: the first email's own (Write to a teacher); later replies answer it as "Re: …"
export async function sendReply(inv, body, who, prior = [], { subject: first = '' } = {}) {
  const test = process.env.INBOX_TEST_TO, to = test || inv.email, subject = first || `Re: ${inv.subject || inv.offering_title || 'Your invitation'}`;
  let via = 'not sent: email isn’t set up here', extra = {};
  if (gmailConfigured()) {
    try {
      const last = [...prior].reverse().find(m => m.ref || m.gthread);
      const r = await sendAsTeam({ to, subject, text: body, threadId: last?.gthread || '', inReplyTo: last?.ref || '' });
      via = test ? 'sent to the test address, from team@' : 'sent from team@'; extra = { ext_id: r.id, ref: r.ref, gthread: r.threadId };
    } catch (e) { console.error('Inbox reply (Gmail) failed', e.message); via = 'email failed, copy it into your own email'; }
  } else if (process.env.RESEND_API_KEY) {
    try { await sendEmail({ to, subject, html: layout(subject, String(body).split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')) }); via = test ? 'sent to the test address' : 'sent'; }
    catch (e) { console.error('Inbox reply failed', e.message); via = 'email failed, copy it into your own email'; }
  }
  return addMessage({ thread: `inv:${inv.id}`, dir: 'out', author: who, to: inv.email, body, via, ...extra }, who);
}

// Pick up teachers' answers from the team mailbox: an email from an invited teacher's address, newest invitation first, becomes a reply on that
// conversation. Each Gmail message is kept once (its id is stored), so checking again never doubles anything. → how many were new
export async function syncInbound(invites, who = 'Team mailbox') {
  if (!gmailConfigured()) return { configured: false, added: 0 };
  const have = new Set((await loadMessages({ light: false })).map(m => m.ext_id).filter(Boolean));
  const open = invites.filter(i => i.status !== 'cancelled' && i.source !== 'onboarding').sort((a, b) => String(b.created_at).localeCompare(a.created_at));
  let added = 0;
  for (const m of (await recentInbound()).reverse()) {
    if (have.has(m.id)) continue;
    const inv = open.find(i => String(i.email).toLowerCase() === m.from); if (!inv || !m.text) continue;
    await addMessage({ thread: `inv:${inv.id}`, at: m.at, dir: 'in', author: inv.name, to: 'team', body: m.text, via: 'email', ext_id: m.id, ref: m.ref, gthread: m.threadId }, who); have.add(m.id); added++;
  }
  return { configured: true, added };
}
