// The invitation inbox's storage: one dashboard-owned tab, "Inbox Messages", on EP-Programming-Calendar (written through store.js, so it is
// conflict-checked and logged). A row is a reply we sent (out), one they sent (in), a private team note (note), a saved draft, or a setting of
// the thread (state: assign / archive). The invitation itself is never copied here: it is read from Faculty Invitations.
import crypto from 'crypto';
import { readPlain, addPlain, createTab, ensureColumns } from './store';
import { sendEmail, layout, esc } from './email';

export const TAB = 'Inbox Messages';
export const COLS = ['id', 'thread', 'at', 'dir', 'author', 'to', 'body', 'via'];
async function ensureTab() { try { await readPlain(TAB, { light: false }); } catch { await createTab(TAB, COLS); return; } await ensureColumns(TAB, COLS); }
export async function loadMessages({ light = true } = {}) { try { return (await readPlain(TAB, { light })).rows.map(r => r.values).filter(r => r.id); } catch { return []; } }
export async function addMessage(m, who) {
  await ensureTab();
  const row = { id: 'M' + crypto.randomBytes(4).toString('hex'), at: new Date().toISOString(), via: '', to: '', ...m };
  await addPlain(TAB, row, { who }); return row;
}
// Send a reply to the teacher. INBOX_TEST_TO sends every reply to one test address instead (nothing reaches a real teacher while it is set).
// Without email set up the reply is still kept on the thread and marked as not sent, so nothing is lost.
export async function sendReply(inv, body, who) {
  const to = process.env.INBOX_TEST_TO || inv.email, subject = `Re: ${inv.offering_title || 'Your invitation'}`;
  let via = 'not sent: email isn’t set up here';
  if (process.env.RESEND_API_KEY) {
    try { await sendEmail({ to, subject, html: layout(subject, String(body).split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')) }); via = process.env.INBOX_TEST_TO ? 'sent to the test address' : 'sent'; }
    catch (e) { console.error('Inbox reply failed', e.message); via = 'email failed, copy it into your own email'; }
  }
  return addMessage({ thread: `inv:${inv.id}`, dir: 'out', author: who, to: inv.email, body, via }, who);
}
