// The invitation drafts made from Program Design › Teachers (rules in invitechain.js): written to the Faculty Invitations tab through store.js,
// edited and sent from Teacher Outreach. Sending goes the same way as a reply: from the team mailbox or the chosen person's Gmail, with the
// signed Yes and Not this time links below the message. Nothing is sent by itself; a held draft that becomes ready gets a task in Today.
import crypto from 'crypto';
import { addPlain, updatePlain, readPlain, createTab, ensureColumns } from './store';
import { INVITES, INVITE_COLS, loadInvites, inviteUrl } from './faculty';
import { draftsFor, nextSteps, defaultReplyBy, OPEN } from './invitechain';
import { loadCalendar } from '../calendar';
import { todayET } from '../events';

const EMAIL = /^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/i;
async function ensureTab() { try { await readPlain(INVITES, { light: false }); } catch { await createTab(INVITES, INVITE_COLS); return; } await ensureColumns(INVITES, INVITE_COLS); }
const refresh = async () => { try { (await import('./refresh')).refreshSite(); } catch (e) { console.error('Refresh after the drafts failed', e.message); } };

// After the picks are saved: make, keep or cancel the drafts. → { made, ready, held, cancelled, skipped }
export async function syncDrafts(series, entry, who) {
  await ensureTab();
  const invites = await loadInvites({ light: false });
  const dates = Object.fromEntries((await loadCalendar().catch(() => [])).filter(e => e.sched_id).map(e => [e.sched_id, e.date]));
  const { add, cancel, skipped } = draftsFor({ series, entry: { ...entry, _dates: dates }, invites, who, me: String(who || '').split(' ')[0] });
  for (const id of cancel) { const i = invites.find(x => x.id === id); if (i) await updatePlain(INVITES, i.row, { status: 'cancelled' }, { before: { status: i.status }, who }); }
  const now = new Date().toISOString();
  for (const r of add) await addPlain(INVITES, { id: 'F' + crypto.randomBytes(4).toString('hex'), created_at: now, ...r }, { who });
  if (add.length || cancel.length) await refresh();
  return { made: add.length, ready: add.filter(r => r.status === 'draft').length, held: add.filter(r => r.status === 'held').length, cancelled: cancel.length, skipped };
}

const fieldsOf = f => ({ name: String(f.name || '').trim().slice(0, 120), email: String(f.email || '').trim().toLowerCase(), subject: String(f.subject || '').trim().slice(0, 200),
  message: String(f.body || '').trim().slice(0, 8000), sent_from: String(f.from || '').trim().toLowerCase(), reply_by: String(f.reply_by || '').trim() });
async function check(f) {
  if (!f.name) throw new Error('Their name, please');
  if (!EMAIL.test(f.email)) throw new Error('A valid email address, please');
  if (f.reply_by && !/^\d{4}-\d{2}-\d{2}$/.test(f.reply_by)) throw new Error('Pick a reply-by date');
  if (f.sent_from) { const { inviteSenders } = await import('./gmail'); if (!inviteSenders().some(s => s.email === f.sent_from)) throw new Error('That address can’t send from here. Choose another.'); }
}
const find = async id => { const inv = (await loadInvites({ light: false })).find(r => r.id === id); if (!inv) throw new Error('That draft isn’t there any more'); return inv; };

// Save a draft's edits without sending (a held one too: every draft can be written ahead)
export async function saveDraft(id, f, who) {
  const inv = await find(id);
  if (!OPEN.includes(inv.status)) throw new Error('This one has already gone.');
  const x = fieldsOf(f); await check(x);
  const team = (await import('./gmail')).inviteSenders().find(s => s.team);
  if (team && x.sent_from === team.email) x.sent_from = '';
  await updatePlain(INVITES, inv.row, x, { before: { status: inv.status }, who });
  await refresh();
  return { ...inv, ...x };
}

// Send the draft: the message, then the signed Yes and Not this time links, from the chosen mailbox; it is then 'sent' with its reply-by date
export async function sendDraft(id, f, who, base) {
  const inv = await find(id);
  if (inv.status === 'held') throw new Error('This one is held back until the choice before it says no or doesn’t answer in time.');
  if (inv.status !== 'draft') throw new Error('This one has already gone.');
  const x = fieldsOf(f); await check(x);
  if (!x.subject) throw new Error('Give the email a subject');
  if (!x.message) throw new Error('Write the email first');
  const team = (await import('./gmail')).inviteSenders().find(s => s.team);
  if (team && x.sent_from === team.email) x.sent_from = '';
  const now = new Date().toISOString(), today = todayET();
  const reply_by = x.reply_by && x.reply_by >= today ? x.reply_by : defaultReplyBy(today);
  if (inv.step === 'ask') return sendFirst(inv, x, reply_by, who);
  const ready = { ...inv, ...x, reply_by, status: 'sent' };
  const body = `${x.message}\n\nYes, I'd love to: ${inviteUrl(base, ready, 'yes')}\nNot this time: ${inviteUrl(base, ready, 'no')}\n\n(Please let us know by ${new Date(`${reply_by}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}.)`;
  await updatePlain(INVITES, inv.row, { ...x, reply_by, status: 'sent', offered_at: now, offered_by: who }, { before: { status: 'draft' }, who });
  const { sendReply } = await import('./inbox');
  const m = await sendReply(ready, body, who, [], { subject: x.subject });
  await updatePlain(INVITES, inv.row, { email_status: m.via }, { before: { status: 'sent' }, who });
  await refresh();
  return { ...ready, email_status: m.via };
}

// Someone new: the informal first email, nothing to click. The conversation is then 'asked', like one started from Write to a teacher, and
// the formal invitation (fee, agreement, Yes) is sent from it once they're interested. It stays on the chain, so the next choice waits for it.
async function sendFirst(inv, x, reply_by, who) {
  const ready = { ...inv, ...x, reply_by, status: 'asked' };
  await updatePlain(INVITES, inv.row, { ...x, reply_by, status: 'asked' }, { before: { status: 'draft' }, who }); // offered_at stays empty until the formal invitation
  const { sendReply } = await import('./inbox');
  const m = await sendReply(ready, x.message, who, [], { subject: x.subject });
  await updatePlain(INVITES, inv.row, { email_status: m.via }, { before: { status: 'asked' }, who });
  await refresh();
  return { ...ready, email_status: m.via };
}

// Each day, and after each "Not this time": expire what wasn't answered in time, and turn the next held choice into a draft with a task in Today
export async function advanceChains(who = 'Teacher Outreach', { today = todayET() } = {}) {
  const invites = await loadInvites({ light: false });
  const { expire, ready } = nextSteps(invites, today);
  for (const id of expire) { const i = invites.find(x => x.id === id); await updatePlain(INVITES, i.row, { status: 'expired' }, { before: { status: 'sent' }, who }); }
  const tasks = [];
  for (const i of ready) {
    await updatePlain(INVITES, i.row, { status: 'draft' }, { before: { status: 'held' }, who });
    const name = `Send ${i.name}’s invitation: ${i.offering_title}`;
    try { const { createTask } = await import('./taskstore'); await createTask({ name, due: today, labels: [String(i.created_by || '').split(' ')[0]].filter(Boolean), description: `Teacher Outreach › Drafts. The choice before didn’t say yes in time, so ${i.name} is next. Edit the draft, then send it. [invite:${i.id}]` }); tasks.push(name); }
    catch (e) { console.error('The task for the next invitation failed', e.message); }
  }
  if (expire.length || ready.length) await refresh();
  return { expired: expire.length, ready: ready.map(i => `${i.name}: ${i.offering_title}`), tasks };
}
