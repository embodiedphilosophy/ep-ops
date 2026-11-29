import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { suggestionsView, dismissSuggestion, restoreSuggestion, dbReason } from '@/lib/ops/adsqueue';
import { buildFromSuggestion } from '@/lib/ops/adsqueuebuild';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;
const bad = (error, status = 400) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

// Ads › Suggestions. Directors and the Ads role; everyone else gets 403. GET reads what the cards are made from (cached reads; no model is asked) and answers with the ranked cards.
// POST { action: 'build', id, confirm }   makes the unsent draft (copy is written once by the copy model; nothing is sent to Meta)
//      { action: 'dismiss', id, reason? } hides a suggestion for 30 days     { action: 'restore', id }  puts a dismissed one back
// Launching is NOT here: it is the Launch button on the draft's review page (POST /api/ops/ads { action: 'launch' }), pressed by a person.
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try { return NextResponse.json(await suggestionsView(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) { console.error('Suggestions read failed', dbReason(e)); return bad(`Couldn’t read the suggestions: ${dbReason(e)}.`, 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({})), me = user.name || user.email, id = String(b.id || '').slice(0, 120);
  if (!/^(widen|new|relaunch):[\w-]+$/.test(id)) return bad('Unknown suggestion', 404);
  try {
    if (b.action === 'build') { if (!b.confirm) return bad('Please confirm first'); return NextResponse.json({ ok: true, ...(await buildFromSuggestion(id, me)) }); }
    if (b.action === 'dismiss') { await dismissSuggestion(id, String(b.reason || ''), me); return NextResponse.json({ ok: true }); }
    if (b.action === 'restore') { await restoreSuggestion(id, me); return NextResponse.json({ ok: true }); }
    return bad('Unknown request');
  } catch (e) { if (e.user) return bad(e.message, 409); console.error('Suggestions write failed', dbReason(e)); return bad('Couldn’t do that just now. Try again in a moment.', 502); }
}
