import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { liveView } from '@/lib/ops/adslive';
import { actOnAdSet, actOnCampaign, reverseChange } from '@/lib/ops/adsmanual';
import { newAdSetOptions, findInterests, addAdSet } from '@/lib/ops/adsnewset';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Ad Campaigns › Live in Meta (lib/ops/adslive.js). Directors and the Ads role, like the rest of Ads; everyone else gets 403 on every request, buttons included.
// GET ?days=today|3|7|30&all=1&q=… → running campaigns (and those that spent in the last 30 days), each with its ad sets, the numbers for the stretch, what the morning rules say, the
//                                   last changes, and whether live changes are on. From the look the safety net saves every hour, so Meta is not asked.
// POST { action: 'adset', id, what: 'pause' | 'resume' | 'raise' | 'lower' | 'set', dollars?, seen, confirm: true }   → one ad set, through the one write gate (lib/ops/adsmanual.js)
// POST { action: 'campaign', id, what: 'pause' | 'resume' | 'raise' | 'lower' | 'set', dollars?, seen, confirm: true }    → the whole campaign (budget: where it holds one)
// GET ?new_for=<campaign Meta id>                                                                                      → what "Add an ad set" needs (lib/ops/adsnewset.js): ad sets to copy from, audiences, a starting budget
// GET ?interests=<word>                                                                                                → Meta's interests for that word (a read)
// POST { action: 'add_adset', campaign, source, audience, countries, age_min, age_max, dollars, name, start, seen, confirm: true } → a new ad set, through the one write gate
// POST { action: 'reverse', action_id, confirm: true }                                                                  → puts one of those changes back, if Meta hasn't changed again since
export async function GET(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const sp = new URL(req.url).searchParams, d = sp.get('days') || '7';
  if (sp.has('new_for') || sp.has('interests')) {
    try {
      const r = sp.has('new_for') ? await newAdSetOptions(sp.get('new_for')) : await findInterests(sp.get('interests'));
      return NextResponse.json(r.ok ? r : { error: r.error }, { status: r.ok ? 200 : r.status || 409 });
    } catch (e) { console.error('Ads new ad set read failed', String(e.message || e).slice(0, 120)); return bad('Couldn’t read that from Meta just now. Try again in a moment.', 502); }
  }
  try { return NextResponse.json({ ...(await liveView({ win: ['today', '3', '7', '30'].includes(d) ? d : '7', all: sp.get('all') === '1', q: (sp.get('q') || '').slice(0, 80) })), can_act: true }); }
  catch (e) { console.error('Ads live view failed', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the ads just now. Try again in a moment.', 502); }
}

export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({})), me = user.name || user.email;
  if (b.confirm !== true) return bad('Please confirm first');
  try {
    let r;
    if (b.action === 'adset') r = await actOnAdSet({ id: b.id, what: String(b.what || ''), dollars: b.dollars, seen: b.seen, who: me });
    else if (b.action === 'campaign' && ['pause', 'resume', 'raise', 'lower', 'set'].includes(b.what)) r = await actOnCampaign({ id: b.id, what: b.what, dollars: b.dollars, seen: b.seen, who: me });
    else if (b.action === 'add_adset') r = await addAdSet(b, me);
    else if (b.action === 'reverse') r = await reverseChange({ actionId: b.action_id, who: me });
    else return bad('Unknown request');
    return NextResponse.json(r.ok ? r : { error: r.error }, { status: r.ok ? 200 : r.status || 409 });
  } catch (e) { console.error('Ads live request failed', String(e.message || e).slice(0, 120)); return bad('Couldn’t do that just now. Nothing was changed. Try again in a moment.', 502); }
}
