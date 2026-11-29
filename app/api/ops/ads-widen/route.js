import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { dbReason } from '@/lib/ops/adsdb';
import { loadOpportunities, draftWiderTest } from '@/lib/ops/forecastopps';
import { currentFloor } from '@/lib/ops/forecast';
import { adsViewOf } from '@/lib/ops/floormath';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Room to widen (Ads). Directors and the Ads role. GET lists the offers that look strong and the audiences not yet tried with them. POST { action: 'draft', campaign_id, confirm: true } makes a NEW
// DRAFT (unsent: nothing goes to Meta) for a person to review. Information first: nothing else changes.
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try { const [opportunities, floor] = await Promise.all([loadOpportunities(), currentFloor()]); return NextResponse.json({ opportunities, floor: adsViewOf(floor) }); }   // the floor beside the list: the ads' side only, never a cost or pay figure
  catch (e) { console.error('Ads widen read failed', dbReason(e)); return bad(`Couldn’t read the campaigns: ${dbReason(e)}.`, 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({}));
  if (b.action !== 'draft') return bad('Unknown request');
  if (!b.confirm) return bad('Please confirm first');
  try { return NextResponse.json({ ok: true, ...(await draftWiderTest(String(b.campaign_id || ''), user.name || user.email)) }); }
  catch (e) { if (e.user) return bad(e.message, 409); console.error('Ads widen failed', dbReason(e)); return bad('Couldn’t make the draft just now. Try again in a moment.', 502); }
}
