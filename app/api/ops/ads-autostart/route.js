import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { logSettingChange } from '@/lib/ops/store';
import { dbProbe } from '@/lib/ops/adsdb';
import { isLive } from '@/lib/ops/meta-ads';
import { getConfig, ceilingsSet } from '@/lib/ops/alerts';
import { readAutostart, setAutostart } from '@/lib/ops/adsautostart';

export const dynamic = 'force-dynamic';
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Ad Campaigns › Rules & automation › Auto-start. Directors and the Ads role can read it; only directors can change it.
// GET  → { on, by, at, live (can Meta really change today?), ceilings (both set?), can_edit }
// POST → directors only: { on: true | false }
async function view(user) {
  const cfg = await getConfig();
  return { ...(await readAutostart()), live: isLive(), ceilings: ceilingsSet(cfg), can_edit: !!user.director };
}
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const probe = await dbProbe();
    if (!probe.ok) return NextResponse.json({ db: false, dbReason: probe.reason, can_edit: !!user.director });
    return NextResponse.json(await view(user));
  } catch (e) { console.error('ads-autostart', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the setting just now.', 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  if (!user.director) return bad('Only directors can switch Auto-start', 403);
  const b = await req.json().catch(() => ({}));
  if (typeof b.on !== 'boolean') return bad('Say whether Auto-start is on or off.');
  try { await setAutostart({ on: b.on, who: user.name || user.email, log: logSettingChange }); return NextResponse.json(await view(user)); }
  catch (e) { console.error('ads-autostart save', String(e.message || e).slice(0, 120)); return bad('That didn’t save. Nothing was changed.', 502); }
}
