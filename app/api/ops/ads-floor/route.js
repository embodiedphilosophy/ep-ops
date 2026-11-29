import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { currentFloor } from '@/lib/ops/forecast';
import { adsViewOf } from '@/lib/ops/floormath';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// The revenue floor as the ad person sees it: where the month stands, what the ads must bring, what they have brought and what more spending would take. Read only.
// Directors and the Ads role. It carries NO cost, payroll, subscription or break-even figure (those are in the forecast, directors only). The pages ask for it after they open, so a slow read never holds them up.
// ?fresh=1 (directors) reads the books again instead of the two-minute copy.
export async function GET(req) {
  const user = await currentUser();
  if (!canAds(user)) return NextResponse.json({ error: 'Ads is for directors and the Ads role' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  const floor = await currentFloor({ fresh: !!user.director && new URL(req.url).searchParams.get('fresh') === '1' });
  return NextResponse.json({ floor: adsViewOf(floor), reason: floor ? '' : 'Ops couldn’t work out the revenue floor just now. Try again in a few minutes.' }, { headers: { 'Cache-Control': 'no-store' } });
}
