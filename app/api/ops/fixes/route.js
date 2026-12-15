import { NextResponse } from 'next/server';
import { refreshSite } from '@/lib/ops/refresh';
import { currentUser } from '@/lib/ops/auth';
import { isStaff, isDirectorOrGM } from '@/lib/ops/nav';
import { reportFix, changeFix } from '@/lib/ops/fixes';
import { syncFeedback } from '@/lib/ops/fixsheet';
import { ConflictError } from '@/lib/ops/store';
import { todayET } from '@/lib/events';

export const dynamic = 'force-dynamic';

// POST { action: 'report', fix } → a new report (anyone on the team), and a task for whoever fixes things
// POST { action: 'start' | 'fixed' | 'jake' | 'withdraw' | 'reopen' | 'note', id, fix?: { notes, link }, before? } → the fixer and directors move it on;
// the person who reported it may withdraw it ("not needed any more") or reopen what they withdrew
// POST { action: 'sync' } → directors: bring in new rows from the feedback sheet now, and bring the sheet up to date
export async function POST(req) {
  const user = await currentUser();
  if (!user || !isStaff(user)) return NextResponse.json({ error: 'Sign in as a team member to report a problem.' }, { status: 403 });
  const b = await req.json().catch(() => ({})), f = b.fix || {};
  try {
    if (b.action === 'report') {
      if (!String(f.title || '').trim()) return NextResponse.json({ error: 'Give it a short title: what isn’t working?' }, { status: 400 });
      if (!String(f.description || '').trim()) return NextResponse.json({ error: 'Say a little about what you saw, so whoever fixes it can find it.' }, { status: 400 });
      const { fix, task } = await reportFix(f, user, todayET()); refreshSite();
      return NextResponse.json({ ok: true, id: fix.id, fixer: fix.fixer, task });
    }
    if (b.action === 'sync') {
      if (!isDirectorOrGM(user)) return NextResponse.json({ error: 'Only a director can sync with the feedback sheet.' }, { status: 403 });
      const r = await syncFeedback({ today: todayET() }); refreshSite();
      return NextResponse.json(r, { status: r.connected ? 200 : 502 });
    }
    if (!b.id) return NextResponse.json({ error: 'Unknown request.' }, { status: 400 });
    const r = await changeFix(String(b.id), String(b.action || ''), f, user, isDirectorOrGM(user), b.before || {});
    if (r.error) return NextResponse.json({ error: r.error }, { status: r.status });
    refreshSite(); return NextResponse.json({ ok: true, status: r.fix.status });
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: 'Someone changed this a moment ago. Reload and try again.' }, { status: 409 });
    console.error('Fixes save failed', e.message);
    return NextResponse.json({ error: 'Could not save. Try again shortly.' }, { status: 502 });
  }
}
