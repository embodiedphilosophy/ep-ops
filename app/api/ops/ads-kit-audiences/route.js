import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { logSettingChange } from '@/lib/ops/store';
import { dbProbe } from '@/lib/ops/adsdb';
import { syncView, setSync, runKitSync } from '@/lib/ops/adskitsync';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Ad Campaigns › Rules & automation › Kit audiences. Directors and the Ads role can read it, switch the daily sync on and off, and "Check" (a dry run: reads Kit, says how many people each audience would have,
// changes nothing). Only DIRECTORS can approve the first real sync, or press Sync now. Only counts are ever returned.
// GET → { on, approved_by, approved_at, live, kit, meta, rows }   POST { action: 'on' | 'off' | 'check' | 'approve' | 'unapprove' | 'sync' }
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const probe = await dbProbe();
    if (!probe.ok) return NextResponse.json({ db: false, dbReason: probe.reason });
    return NextResponse.json({ ...(await syncView()), can_approve: !!user.director });
  } catch (e) { console.error('ads-kit-audiences', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the setting just now.', 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const { action } = await req.json().catch(() => ({})), who = user.name || user.email;
  if (['approve', 'unapprove', 'sync'].includes(action) && !user.director) return bad('Only directors can approve the first real sync or run it', 403);
  try {
    if (action === 'check') return NextResponse.json({ result: await runKitSync({ preview: true }) });
    if (action === 'sync') {
      const v = await syncView();
      if (!v.approved_at) return bad('Approve the first real sync first.');
      return NextResponse.json({ result: await runKitSync({ force: true }) });
    }
    const err = await setSync(action, { who, log: logSettingChange });
    return err ? bad(err) : NextResponse.json({ ...(await syncView()), can_approve: !!user.director });
  } catch (e) { console.error('ads-kit-audiences post', String(e.message || e).replace(/[^\s@()]+@[^\s@()]+/g, '(address)').slice(0, 120)); return bad('That didn’t go through. Nothing was sent to Meta.', 502); }
}
