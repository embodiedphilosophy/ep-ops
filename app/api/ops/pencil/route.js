import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { pencil, dropPencilled, setupPencilled, pencilledRows } from '@/lib/ops/pencilled';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// POST { action: 'pencil', name, parent, track, start, count, every, time }   hold a program (nothing public)
//      { action: 'retry', id }                                               run the setup again (steps already done are skipped)
//      { action: 'drop', id }                                                 let a pencilled program go
export async function POST(req) {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can change programs', 403);
  const b = await req.json().catch(() => ({})), who = user.name || user.email;
  try {
    if (b.action === 'pencil') { const r = await pencil(b, who); return NextResponse.json({ ok: true, id: r.id }); }
    if (b.action === 'drop') { await dropPencilled(String(b.id), who); return NextResponse.json({ ok: true }); }
    if (b.action === 'retry') {
      const p = (await pencilledRows({ fresh: true })).find(r => r.id === String(b.id));
      if (!p) return fail('That pencilled program isn’t on the list', 404);
      if (!p.teacher_email) return fail('No teacher has said yes yet, so there is nothing to set up');
      const r = await setupPencilled(p.id, { name: p.teacher_name, email: p.teacher_email }, who); refreshSite();
      return NextResponse.json({ ok: true, log: r.log });
    }
    return fail('Unknown action');
  } catch (e) { console.error('Pencil action failed', b.action, e.message); return fail(e.message, 502); }
}
