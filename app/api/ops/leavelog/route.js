import { NextResponse } from 'next/server';
import { refreshSite } from '@/lib/ops/refresh';
import { currentUser } from '@/lib/ops/auth';
import { isStaff, isDirectorOrGM } from '@/lib/ops/nav';
import { addEntry, changeEntry } from '@/lib/ops/leavelog';
import { ConflictError } from '@/lib/ops/store';
import { todayET } from '@/lib/events';

export const dynamic = 'force-dynamic';

// POST { action: 'add' | 'edit' | 'close' | 'reopen', id?, entry?, before? } → the leave log (staff add; the interim lead and directors edit; the owner or a lead closes)
export async function POST(req) {
  const user = await currentUser();
  if (!user || !isStaff(user)) return NextResponse.json({ error: 'Sign in as a team member to use the leave log.' }, { status: 403 });
  const b = await req.json().catch(() => ({})), lead = isDirectorOrGM(user), f = b.entry || {};
  try {
    if (b.action === 'add') {
      if (!String(f.what || '').trim()) return NextResponse.json({ error: 'Say what happened, in a line.' }, { status: 400 });
      if (f.when && !/^\d{4}-\d{2}-\d{2}$/.test(f.when)) return NextResponse.json({ error: 'That date isn’t right.' }, { status: 400 });
      const e = await addEntry(f, user, lead, todayET()); refreshSite(); return NextResponse.json({ ok: true, id: e.id });
    }
    if (!['edit', 'close', 'reopen'].includes(b.action) || !b.id) return NextResponse.json({ error: 'Unknown request.' }, { status: 400 });
    if (b.action === 'edit' && !String(f.what || '').trim()) return NextResponse.json({ error: 'Say what happened, in a line.' }, { status: 400 });
    const r = await changeEntry(String(b.id), b.action, f, user, lead, b.before || {});
    if (r.error) return NextResponse.json({ error: r.error }, { status: r.status });
    refreshSite(); return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: 'Someone changed this entry a moment ago. Reload and try again.' }, { status: 409 });
    console.error('Leave log save failed', e.message);
    return NextResponse.json({ error: 'Could not save. Try again shortly.' }, { status: 502 });
  }
}
