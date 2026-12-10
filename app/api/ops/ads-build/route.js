import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { buildChoices, libraryPictures, newCampaign, newAd } from '@/lib/ops/adsbuild';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Ads › Build (lib/ops/adsbuild.js). Directors and the Ads role, like the rest of Ads; everyone else gets 403.
// GET                → the campaigns made outside Ops that can take something new, with their ad sets; the goals, buttons and limits the forms use
// GET ?pictures=1    → pictures from the Image Library for a new ad
// POST { action: 'campaign', name, goal, budget_on, dollars, end_date, confirm: true }                                   → a new campaign, paused and empty, through the one write gate
// POST { action: 'ad', campaign, adsets, picture, focus, name, headline, text, description, link, cta, confirm: true }    → a new ad in those ad sets, through the one write gate
export async function GET(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const sp = new URL(req.url).searchParams;
    const r = sp.has('pictures') ? await libraryPictures() : await buildChoices();
    return NextResponse.json(r);
  } catch (e) { console.error('Ads build read failed', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the campaigns just now. Try again in a moment.', 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({})), me = user.name || user.email;
  if (b.confirm !== true) return bad('Please confirm first');
  try {
    const r = b.action === 'campaign' ? await newCampaign(b, me) : b.action === 'ad' ? await newAd(b, me) : { ok: false, status: 400, error: 'Unknown action' };
    return NextResponse.json(r.ok ? r : { error: r.error }, { status: r.ok ? 200 : r.status || 409 });
  } catch (e) { console.error('Ads build failed', String(e.message || e).slice(0, 120)); return bad('That didn’t work, and nothing was made. Try again in a moment.', 502); }
}
