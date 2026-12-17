import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { logSettingChange } from '@/lib/ops/store';
import { isLive } from '@/lib/ops/meta-ads';
import { readPwycPlan, setPwycPlan } from '@/lib/ops/adsproposals';

export const dynamic = 'force-dynamic';
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Ad Campaigns › Rules & automation › Pay-what-you-can plan: Automatic (day-8 changes made by Ops, with an Undo) or Ask first.
// GET → { auto, by, at, read, live, can_edit }   POST (directors) { auto: true | false }
const view = async user => ({ ...(await readPwycPlan()), live: isLive(), can_edit: !!user.director });
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try { return NextResponse.json(await view(user)); }
  catch (e) { console.error('ads-pwyc-plan', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the setting just now.', 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  if (!user.director) return bad('Only directors can change this', 403);
  const b = await req.json().catch(() => ({}));
  if (typeof b.auto !== 'boolean') return bad('Say Automatic or Ask first.');
  try { await setPwycPlan({ auto: b.auto, who: user.name || user.email, log: logSettingChange }); return NextResponse.json(await view(user)); }
  catch (e) { console.error('ads-pwyc-plan save', String(e.message || e).slice(0, 120)); return bad('That didn’t save. Nothing was changed.', 502); }
}
