import { NextResponse } from 'next/server';
import { refreshCopies } from '@/lib/google';

// Every minute (vercel.json cron), with SHEET_COPY_FIRST=1: refresh the database copy of every sheet tab a page has read in the last two days,
// with batch reads (one Google read per 40 tabs of a spreadsheet), so pages read the copy and rarely ask Google (Dec 17 2026).
// It only reads Google and writes the dashboard's own copy: nothing in the sheets, Kit, Circle or email changes, so it isn't held by OPS_LIVE.
// By hand: /api/ops/sheet-copy?key=CRON_SECRET
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (process.env.SHEET_COPY_FIRST !== '1') return NextResponse.json({ skipped: true, reason: 'Pages read Google directly (SHEET_COPY_FIRST is not 1).' });
  const started = Date.now();
  try {
    const r = await refreshCopies();
    return NextResponse.json({ ok: true, ...r, ms: Date.now() - started });
  } catch (e) {
    console.error('Sheet copy refresh failed', e.message);
    return NextResponse.json({ ok: false, error: e.message }, { status: 502 });
  }
}
