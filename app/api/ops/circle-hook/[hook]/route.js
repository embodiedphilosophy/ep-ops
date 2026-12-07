import { NextResponse } from 'next/server';
import { handle } from '@/lib/ops/circlehooks';
import { setHealth } from '@/lib/ops/socialhealth';

// Circle workflows post here (lib/ops/circlehooks.js). The address ends in the same hook id the workflow used with
// Make, which is what tells this which job to do; anything else gets a 404. A dry run until CIRCLE_HOOKS=live.
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req, { params }) {
  const { hook } = await params;
  const url = new URL(req.url);
  let body = {};
  try { body = await req.json(); } catch { try { body = Object.fromEntries(new URLSearchParams(await req.text())); } catch {} }
  try {
    const { status, result } = await handle(hook, body, url.searchParams);
    if (status === 200) {
      console.log('Circle hook', JSON.stringify(result));   // job and steps only: no names or emails
      await setHealth('job_circle_hooks', { ok: true, dry: result.dry, waiting: 1, done: result.done ? 1 : 0, failed: 0, left: 0, note: `${result.job}: ${result.done ? 'done' : result.dry ? 'dry run' : 'nothing to do'}` }).catch(() => {});
    }
    return NextResponse.json(result, { status });
  } catch (e) {
    console.error('Circle hook failed', e.message);
    await setHealth('job_circle_hooks', { ok: false, error: String(e.message).replace(/\S+@\S+/g, '…').slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
