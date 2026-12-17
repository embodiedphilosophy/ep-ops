import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { logSettingChange } from '@/lib/ops/store';
import { dbProbe } from '@/lib/ops/adsdb';
import { isLive } from '@/lib/ops/meta-ads';
import { readDrafts, saveDrafts } from '@/lib/ops/adsdrafts';

export const dynamic = 'force-dynamic';
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Ad Campaigns › Rules & automation › Wisdom drafts (directors and the Ads role): GET → the settings + { live }; POST → the same fields, saved.
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const probe = await dbProbe();
    if (!probe.ok) return NextResponse.json({ db: false, dbReason: probe.reason });
    return NextResponse.json({ ...(await readDrafts()), live: isLive() });
  } catch (e) { console.error('ads-wisdom', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the setting just now.', 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({}));
  try {
    const err = await saveDrafts({ on: b.on === true, lead_days: b.lead_days, skip: b.skip, template: b.template, retarget_template: b.retarget_template }, { who: user.name || user.email, log: logSettingChange });
    return err ? bad(err) : NextResponse.json({ ...(await readDrafts()), live: isLive() });
  } catch (e) { console.error('ads-wisdom save', String(e.message || e).slice(0, 120)); return bad('That didn’t save. Nothing was changed.', 502); }
}
