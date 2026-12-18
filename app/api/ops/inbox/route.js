import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents, isStaff } from '@/lib/ops/nav';
import { loadInvites, inviteToken, accept, decline, cancelInvite } from '@/lib/ops/faculty';
import { gmailCheck } from '@/lib/ops/gmail';
import { addMessage, sendReply, loadMessages, syncInbound } from '@/lib/ops/inbox';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// POST { action, thread: 'inv:<id>', body?, to? }
//   sync (look in the team mailbox for new answers) · reply (send it, and keep it on the thread) · draft · note (private, only the team sees it) · logreply (keep a reply they sent by email)
//   assign { to } · archive · unarchive · confirm (they said yes by email) · decline (a polite no)
//   delete (take the conversation off the inbox: the invitation is marked cancelled, its link stops working, nothing is sent and the row stays on the sheet)
export async function POST(req) {
  const res = await run(req); if (res.status === 200) refreshSite(); return res;
}
async function run(req) {
  const user = await currentUser();
  if (!user || !isStaff(user)) return fail('Please sign in again', 401);
  const b = await req.json().catch(() => ({})), who = user.name || user.email, id = String(b.thread || '').replace(/^inv:/, ''), body = String(b.body || '').trim();
  const editor = canEditEvents(user), base = process.env.OPS_ORIGIN || new URL(req.url).origin;
  try {
    const inv = (await loadInvites({ light: false })).find(i => i.id === id);
    const thread = `inv:${id}`;
    if (b.action === 'sync') { if (!editor) return fail('Only Jacob, Irene and Floss can check the team mailbox', 403); const address = b.check ? await gmailCheck() : ''; const r = await syncInbound(await loadInvites({ light: false }), who); return NextResponse.json({ ok: true, address, ...r }); }
    if (!inv) return fail('That conversation isn’t there any more', 404);
    if (b.action === 'note') { if (!body) return fail('Write the note first'); await addMessage({ thread, dir: 'note', author: who, body }, who); return NextResponse.json({ ok: true }); }
    if (b.action === 'assign') { await addMessage({ thread, dir: 'state', author: who, body: `assign:${String(b.to || '').slice(0, 40)}` }, who); return NextResponse.json({ ok: true }); }
    if (!editor) return fail('Only Jacob, Irene and Floss can reply to teachers', 403);
    if (b.action === 'reply') { if (!body) return fail('Write your reply first'); const m = await sendReply(inv, body, who, (await loadMessages({ light: false })).filter(x => x.thread === thread)); return NextResponse.json({ ok: true, via: m.via }); }
    if (b.action === 'draft') { await addMessage({ thread, dir: 'draft', author: who, body }, who); return NextResponse.json({ ok: true }); }
    if (b.action === 'logreply') { if (!body) return fail('Paste what they wrote'); await addMessage({ thread, dir: 'in', author: inv.name, to: 'team', body, via: 'added by the team' }, who); return NextResponse.json({ ok: true }); }
    if (b.action === 'archive' || b.action === 'unarchive') { await addMessage({ thread, dir: 'state', author: who, body: `archive:${b.action === 'archive' ? 'on' : 'off'}` }, who); return NextResponse.json({ ok: true }); }
    if (b.action === 'confirm') { await accept(inviteToken(inv), { base }); refreshSite(); return NextResponse.json({ ok: true }); }
    if (b.action === 'delete') { await cancelInvite(inv.id, who); return NextResponse.json({ ok: true }); }
    if (b.action === 'decline') { await decline(inviteToken(inv), base); return NextResponse.json({ ok: true }); }
    return fail('Unknown action');
  } catch (e) { console.error('Inbox action failed', b.action, e.message); return fail(e.message, 502); }
}
