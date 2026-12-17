import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { logSettingChange } from '@/lib/ops/store';
import { dbProbe } from '@/lib/ops/adsdb';
import { isLive } from '@/lib/ops/meta-ads';
import { readPass, savePass } from '@/lib/ops/adspass';

export const dynamic = 'force-dynamic';
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Ad Campaigns › Rules & automation › Meditation Pass (directors and the Ads role): GET → the settings + { live }; POST → the same fields, saved.
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const probe = await dbProbe();
    if (!probe.ok) return NextResponse.json({ db: false, dbReason: probe.reason });
    return NextResponse.json({ ...(await readPass()), live: isLive() });
  } catch (e) { console.error('ads-pass', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the setting just now.', 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({}));
  try {
    const err = await savePass({ target: b.target, max: b.max, min_spend: b.min_spend, template_ad: b.template_ad, adset: b.adset }, { who: user.name || user.email, log: logSettingChange });
    return err ? bad(err) : NextResponse.json({ ...(await readPass()), live: isLive() });
  } catch (e) { console.error('ads-pass save', String(e.message || e).slice(0, 120)); return bad('That didn’t save. Nothing was changed.', 502); }
}
