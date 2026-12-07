import { NextResponse } from 'next/server';
import { samcart } from '@/lib/ops/ssaccess';
import { setHealth } from '@/lib/ops/socialhealth';

// SamCart's notifications (lib/ops/ssaccess.js): Sādhana School orders, refunds, cancellations and plan changes →
// Circle spaces + Kit tags. The address ends in the same hook id SamCart used with Make; anything else gets a 404.
// A dry run until SS_ACCESS=live.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const HOOK = 'ra1tuwwlkpoz9bwyeus67igw53ou4qh3';

export async function POST(req, { params }) {
  if ((await params).hook !== HOOK) return NextResponse.json({ error: 'unknown hook' }, { status: 404 });
  let body = {};
  try { body = await req.json(); } catch { try { body = Object.fromEntries(new URLSearchParams(await req.text())); } catch {} }
  try {
    const r = await samcart(body);
    console.log('SamCart access', JSON.stringify(r));   // steps only: no names or emails
    if (!r.skipped) await setHealth('job_ss_access', { ok: !r.failed.length, dry: r.dry, waiting: 1, done: r.dry ? 0 : 1, failed: r.failed.length, left: 0, note: `SamCart ${r.action} (${r.tier})${r.failed.length ? ': ' + r.failed.join(', ') : ''}` }).catch(() => {});
    return NextResponse.json(r);
  } catch (e) {
    console.error('SamCart access failed', String(e.message).replace(/\S+@\S+/g, '…'));
    await setHealth('job_ss_access', { ok: false, error: String(e.message).replace(/\S+@\S+/g, '…').slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
