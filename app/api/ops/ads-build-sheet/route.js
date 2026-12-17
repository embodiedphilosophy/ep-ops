import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { rawAd } from '@/lib/ops/adsbuildsheet';

export const dynamic = 'force-dynamic';

// Ad Campaigns › Build dashboard, for directors: GET ?ad=<Meta ad ID> → what Meta sends for that ad's creative, with every picture's size.
// Read only; no token or account detail is in the answer.
export async function GET(req) {
  const user = await currentUser();
  if (!user?.director) return NextResponse.json({ error: 'Directors only' }, { status: 403 });
  const id = new URL(req.url).searchParams.get('ad') || '';
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Give an ad ID: ?ad=123' }, { status: 400 });
  try { const r = await rawAd(id); return NextResponse.json(r, { status: r.ok ? 200 : 502 }); }
  catch (e) { console.error('ads-build-sheet raw', String(e.message || e).slice(0, 120)); return NextResponse.json({ error: 'Meta didn’t answer.' }, { status: 502 }); }
}
