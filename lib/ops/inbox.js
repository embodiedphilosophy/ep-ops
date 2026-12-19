// The invitation inbox's storage: one dashboard-owned tab, "Inbox Messages", on EP-Programming-Calendar (written through store.js, so it is
// conflict-checked and logged). A row is a reply we sent (out), one they sent (in), a private team note (note), a saved draft, or a setting of
// the thread (state: assign / archive). The invitation itself is never copied here: it is read from Faculty Invitations.
import crypto from 'crypto';
import { readPlain, addPlain, createTab, ensureColumns } from './store';
import { sendEmail, layout, esc } from './email';
import { gmailConfigured, sendAsTeam, sendAs, recentInbound, threadMessages, inviteSenders } from './gmail';

export const TAB = 'Inbox Messages';
// from_box: the mailbox a Gmail message is in ('team', or the person's address for a conversation started from their Gmail): its gthread is that mailbox's
export const COLS = ['id', 'thread', 'at', 'dir', 'author', 'to', 'body', 'via', 'ext_id', 'ref', 'gthread', 'from_box'];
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
// A conversation started from Jacob's or Floss's own Gmail (inv.sent_from) carries on from there, in the same Gmail thread; the rest go from team@.
export function senderOf(inv) {
  const from = String(inv.sent_from || '').trim().toLowerCase();
  return (from && inviteSenders().find(s => s.email === from && !s.team)) || null;
}
export async function sendReply(inv, body, who, prior = [], { subject: first = '' } = {}) {
  const test = process.env.INBOX_TEST_TO, to = test || inv.email, subject = first || `Re: ${inv.subject || inv.offering_title || 'Your invitation'}`;
  let via = 'not sent: email isn’t set up here', extra = {};
  if (gmailConfigured()) {
    const person = senderOf(inv), from = person ? person.email : 'team@';
    try {
      if (inv.sent_from && !person) throw new Error(`${inv.sent_from} can’t send from here any more`);
      // a Gmail thread belongs to one mailbox: continue the newest message in the mailbox this reply goes from (older rows are team@'s)
      const box = person ? person.email : 'team', last = [...prior].reverse().find(m => (m.ref || m.gthread) && (m.from_box || 'team') === box);
      const m = { to, subject, text: body, threadId: last?.gthread || '', inReplyTo: last?.ref || '' };
      const r = person ? await sendAs({ ...m, from: person.email, name: person.name }) : await sendAsTeam(m);
      const by = person && who && !new RegExp(`^${person.name.split(' ')[0]}`, 'i').test(who) ? ` by ${who}` : '';
      via = test ? `sent to the test address, from ${from}${by}` : `sent from ${from}${by}`; extra = { ext_id: r.id, ref: r.ref, gthread: r.threadId, from_box: person ? person.email : 'team' };
    } catch (e) { console.error('Inbox reply (Gmail) failed', e.message); via = /can’t send from here/.test(e.message) ? `not sent: ${e.message}` : 'email failed, copy it into your own email'; }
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
  const stored = await loadMessages({ light: false });
  // a message is kept once: by its Gmail id, or by its Message-ID (the same email can reach two mailboxes, e.g. when they copy team@)
  const have = new Set(stored.flatMap(m => [m.ext_id, m.ref ? `ref:${m.ref}` : '']).filter(Boolean));
  const open = invites.filter(i => !['cancelled', 'draft', 'held'].includes(i.status) && i.source !== 'onboarding').sort((a, b) => String(b.created_at).localeCompare(a.created_at));
  let added = 0;
  for (const m of (await recentInbound()).reverse()) {
    if (have.has(m.id) || (m.ref && have.has(`ref:${m.ref}`))) continue;
    const inv = open.find(i => String(i.email).toLowerCase() === m.from); if (!inv || !m.text) continue;
    await addMessage({ thread: `inv:${inv.id}`, at: m.at, dir: 'in', author: inv.name, to: 'team', body: m.text, via: 'email', ext_id: m.id, ref: m.ref, gthread: m.threadId, from_box: 'team' }, who); have.add(m.id); if (m.ref) have.add(`ref:${m.ref}`); added++;
  }
  // conversations started from Jacob's or Floss's own Gmail: their answers arrive there, so read that one thread in that mailbox (nothing else
  // in it), for conversations still open or answered in the last four months
  const since = new Date(Date.now() - 120 * 864e5).toISOString();
  // (an older conversation counts again once something new goes from that mailbox, such as the onboarding invitation sent as Jacob)
  const recentOut = i => stored.some(m => m.thread === `inv:${i.id}` && m.dir === 'out' && m.from_box === String(i.sent_from).toLowerCase() && String(m.at) >= since);
  for (const inv of open.filter(i => i.sent_from && senderOf(i) && (String(i.created_at) >= since || recentOut(i)))) {
    const box = String(inv.sent_from).toLowerCase(), thread = `inv:${inv.id}`;
    // each of its Gmail threads in that mailbox (the onboarding invitation can start a new one)
    const gthreads = [...new Set(stored.filter(m => m.thread === thread && m.dir === 'out' && m.from_box === box && m.gthread).map(m => m.gthread))];
    if (!gthreads.length) continue;
    let msgs = []; try { for (const g of gthreads) msgs.push(...await threadMessages(box, g)); } catch (e) { console.error('Reading the conversation in', box, 'failed', e.message); continue; }
    for (const m of msgs) {
      if (have.has(m.id) || (m.ref && have.has(`ref:${m.ref}`)) || !m.text || m.from !== String(inv.email).toLowerCase()) continue;
      await addMessage({ thread, at: m.at, dir: 'in', author: inv.name, to: box, body: m.text, via: `email to ${box}`, ext_id: m.id, ref: m.ref, gthread: m.threadId, from_box: box }, who); have.add(m.id); if (m.ref) have.add(`ref:${m.ref}`); added++;
    }
  }
  return { configured: true, added };
}
