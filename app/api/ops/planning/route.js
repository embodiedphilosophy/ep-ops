import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditEvents } from '@/lib/ops/nav';
import { seedPlan, savePlanText, savePerson, addPerson, setStatus, startGroup, sendInvitation, place, unplace, approveRota } from '@/lib/ops/facultyplan';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// Teachers › Faculty planning. Editors only (Jacob, Irene, Floss: the people who invite faculty). POST { action, plan, ... }
//   seed · plan (overview text) · person (edit) · add (a person) · status (ready | skipped | '' | declined, ids) · group (start a group's turn)
//   send (the invitation, or nudge: true; manual: true when they sent it from their own email) · place · unplace · rota (approve the core rota)
export async function POST(req) {
  const res = await act(req);
  if (res.status === 200) refreshSite();   // every change expires the cached reads, so the page shows it at once
  return res;
}
async function act(req) {
  const user = await currentUser();
  if (!user) return fail('Please sign in again', 401);
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can change the faculty plan', 403);
  const b = await req.json().catch(() => ({})), who = user.name || user.email, base = process.env.OPS_ORIGIN || process.env.OPS_URL || new URL(req.url).origin;
  try {
    switch (b.action) {
      case 'seed': return NextResponse.json({ ok: true, plan: await seedPlan(who) });
      case 'plan': await savePlanText(b.plan, b.changes, who); return NextResponse.json({ ok: true });
      case 'person': await savePerson(b.id, b.changes, who); return NextResponse.json({ ok: true });
      case 'add': return NextResponse.json({ ok: true, person: await addPerson(b.plan, b.person || {}, who) });
      case 'status': return NextResponse.json({ ok: true, n: await setStatus([].concat(b.ids || []), String(b.status ?? ''), who) });
      case 'group': return NextResponse.json({ ok: true, names: await startGroup(b.plan, b.role, b.group, who) });
      case 'send': return NextResponse.json({ ok: true, ...(await sendInvitation(b.id, b, user, base)) });
      case 'place': { const r = await place(b.plan, b, who, base); return NextResponse.json({ ok: true, placed: r }); }
      case 'unplace': await unplace(b.plan, b.id, who); return NextResponse.json({ ok: true });
      case 'rota': { const n = await approveRota(b.plan, b.picks || {}, who, base); return NextResponse.json({ ok: true, n }); }
      default: return fail('Unknown action');
    }
  } catch (e) {
    console.error('Faculty planning failed', b.action, e.message);
    return fail(/^Sheets|^Google/.test(e.message) ? 'Google didn’t answer. Try again in a minute.' : e.message, /^Gmail/.test(e.message) ? 502 : 400);
  }
}
