import { NextResponse } from 'next/server';
import { tagGroups, navaratri } from '@/lib/ops/ssaccess';
import { setHealth } from '@/lib/ops/socialhealth';

// Kit webhooks (lib/ops/ssaccess.js). The address ends in the same hook id the Kit webhook used with Make, which
// says which job to do; the rest of the address (?tag=&action=) is kept. Anything else gets a 404.
// A dry run until SS_ACCESS=live.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const HOOKS = { '7tbezvyb4u9rdjgiymctjc8wpbvzn05h': ['Kit tag → Circle groups', tagGroups], e4ve9xaxtifj599q8vumv1soxvw1xu1w: ['Navarātri → Circle', (b, _p, o) => navaratri(b, o)] };

export async function POST(req, { params }) {
  const job = HOOKS[(await params).hook];
  if (!job) return NextResponse.json({ error: 'unknown hook' }, { status: 404 });
  let body = {};
  try { body = await req.json(); } catch {}
  try {
    const r = await job[1](body, new URL(req.url).searchParams);
    console.log('Kit hook', job[0], JSON.stringify(r));   // no emails
    if (!r.skipped) await setHealth('job_ss_access', { ok: !r.failed.length, dry: r.dry, waiting: 1, done: r.dry ? 0 : 1, failed: r.failed.length, left: 0, note: `${job[0]}${r.action ? ` (${r.action})` : ''}${r.failed.length ? ': ' + r.failed.join(', ') : ''}` }).catch(() => {});
    return NextResponse.json(r);
  } catch (e) {
    console.error('Kit hook failed', job[0], String(e.message).replace(/\S+@\S+/g, '…'));
    await setHealth('job_ss_access', { ok: false, error: String(e.message).replace(/\S+@\S+/g, '…').slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
