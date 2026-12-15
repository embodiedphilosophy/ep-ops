import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { customersView, runCustomers, scrub, guardMs } from '@/lib/ops/adscustomers';
import { retentionView } from '@/lib/ops/adsretention';
import { funnelsView } from '@/lib/ops/adsfunnels';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;   // the job's own clock (80 seconds, lib/ops/adscustomers.js) and the guard below (105) both end inside this; the daily job's route says the same
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
let lastRun = 0;

// Ads › Customer value. Directors and the Ads role, like the rest of Ads; everyone else gets 403. READ ONLY: nothing here writes to Kit, Circle or Meta. Every answer is JSON, whatever goes wrong,
// and nothing in any answer is a person: only counts, sums and percentages, with any group of fewer than 5 customers left without numbers.
// GET                    → what has been read so far and the groups (by first campaign tag, by source and medium, by first product, and by how they first bought when the sales come from the revenue sheet). Only reads what is saved.
// GET ?section=retention → repeat buying and what people buy next (lib/ops/adsretention.js), from the same saved ledger: counts and percentages only.
// GET ?section=funnels   → each pay-what-you-can course's buyers and how many took its after-purchase offer (lib/ops/adsfunnels.js), split by the course purchase's campaign tag.
// POST { action: 'run' } → "Read the sales now": the same job the daily cron runs (a few more pages, it resumes where it stopped), at most once a minute. It keeps to its own time budget and saves as it goes.
export async function GET(req) {
  try {
    const user = await currentUser();
    if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
    const section = new URL(req.url).searchParams.get('section');
    if (section === 'retention') return NextResponse.json(await retentionView());
    if (section === 'funnels') return NextResponse.json(await funnelsView());
    return NextResponse.json(await customersView());
  } catch (e) { console.error('Customer value read failed', scrub(e)); return bad(`Couldn’t read customer value just now (${scrub(e) || 'no reason given'}). Try again in a moment.`, 502); }
}

export async function POST(req) {
  try {
    const user = await currentUser();
    if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
    const b = await req.json().catch(() => ({}));
    if (b.action !== 'run') return bad('Unknown request');
    const wait = Math.ceil((60000 - (Date.now() - lastRun)) / 1000);
    if (wait > 0) return NextResponse.json({ error: `The sales were only just read. You can read them again in ${wait} seconds.`, wait }, { status: 429 });
    lastRun = Date.now();
    const live = {}, work = runCustomers({ live }), late = Symbol('late');
    work.catch(() => {});   // if the guard answered first, a failure after that is not worth an unhandled error
    let timer; const guard = new Promise(res => { timer = setTimeout(() => res(late), guardMs()); });
    let r; try { r = await Promise.race([work, guard]); } finally { clearTimeout(timer); }
    if (r === late) return NextResponse.json({ ok: true, run: { ...live, timedOut: true, note: 'This read was stopped just before the server’s time limit. What was read is kept, and the next press (or the next daily run) carries on from there.' }, view: await customersView().catch(() => null) });
    return NextResponse.json({ ok: true, run: r, view: await customersView() });
  } catch (e) { console.error('Customer value run failed', scrub(e)); return bad(`Couldn’t read the sales just now (${scrub(e) || 'no reason given'}). Try again in a minute.`, 502); }
}
