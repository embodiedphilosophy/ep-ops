import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { readProposals, decide } from '@/lib/ops/adsproposals';
import { todayET } from '@/lib/events';

export const dynamic = 'force-dynamic';
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// What Ops proposes for a person to approve (Ads › Calendar, and Today). Directors and the Ads role.
// GET  → { proposals: [...] }   POST { id, decision: 'approve' | 'dismiss' }
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try { return NextResponse.json({ proposals: await readProposals() }); }
  catch (e) { console.error('ads-proposals', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the proposals just now.', 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({}));
  if (!Number.isInteger(Number(b.id)) || !['approve', 'dismiss'].includes(b.decision)) return bad('Say which proposal, and approve or dismiss.');
  try { return NextResponse.json(await decide(b.id, b.decision, { who: user.name || user.email, today: todayET() })); }
  catch (e) { return bad(String(e.message || 'That didn’t go through.').slice(0, 300), 409); }
}
