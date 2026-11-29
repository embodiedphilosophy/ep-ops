import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { experimentsView, planExperiment, cancelExperiment, readNow, dbReason } from '@/lib/ops/adsexperiments';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;
const bad = (error, status = 400) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

// Ads › Experiments and Findings. Directors and the Ads role; everyone else gets 403. GET reads what is saved plus the same cached reads the Suggestions page uses (no model, no Meta) and answers with the proposals,
// the planned, running and finished experiments, the launched suggestions waiting to be written up, and the findings.
// POST { action: 'plan', id: 'exp:widen:…', confirm }   builds the unsent draft for a proposed experiment (the existing "Build the draft"; nothing is sent to Meta). The test starts only when a person launches that draft.
//      { action: 'read', kind: 'experiment' | 'suggestion', id }   "Read it now": reads the result from the saved numbers and, if it is due and has enough, writes the verdict and the finding. Read only.
//      { action: 'cancel', id }   a planned or running experiment is cancelled (a running campaign is not touched)
// Nothing here ever launches, starts, pauses or changes anything in Meta.
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try { return NextResponse.json(await experimentsView(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) { console.error('Experiments read failed', dbReason(e)); return bad(`Couldn’t read the experiments: ${dbReason(e)}.`, 502); }
}
export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({})), me = user.name || user.email, id = String(b.id || '').slice(0, 160);
  try {
    if (b.action === 'plan') { if (!/^exp:widen:[\w-]+$/.test(id)) return bad('Unknown experiment', 404); if (!b.confirm) return bad('Please confirm first'); return NextResponse.json({ ok: true, ...(await planExperiment(id, me)) }); }
    if (b.action === 'cancel') { if (!/^exp_\w+$/.test(id)) return bad('Unknown experiment', 404); return NextResponse.json(await cancelExperiment(id, me)); }
    if (b.action === 'read') {
      if (!['experiment', 'suggestion'].includes(b.kind) || !/^(exp_\w+|(widen|new|relaunch):[\w-]+)$/.test(id)) return bad('Unknown experiment', 404);
      const r = await readNow(b.kind, id, me);
      return NextResponse.json({ ok: true, done: r.done, verdict: r.verdict, finding_id: r.finding?.id || '' });
    }
    return bad('Unknown request');
  } catch (e) { if (e.user) return bad(e.message, 409); console.error('Experiments write failed', dbReason(e)); return bad('Couldn’t do that just now. Try again in a moment.', 502); }
}
