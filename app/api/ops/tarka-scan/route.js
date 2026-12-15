import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { currentUser } from '@/lib/ops/auth';
import { canTarka } from '@/lib/ops/nav';
import { scan, MIN_GAP_MS } from '@/lib/ops/tarkascan';
import { getSettings } from '@/lib/ops/tarka';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Discover's weekly research scan (Mondays, vercel.json), and "Scan now" (POST, the Tarka team). lib/ops/tarkascan.js.
// By hand: ?key=CRON_SECRET. It only reads the web and adds rows to Discover; nothing is sent to anyone.
export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
  try { const r = await scan(); console.log('tarka scan', JSON.stringify(r)); return NextResponse.json(r); }
  catch (e) { console.error('tarka scan failed', e.message); return NextResponse.json({ error: e.message }, { status: 500 }); }
}
export async function POST() {
  const user = await currentUser();
  if (!canTarka(user)) return NextResponse.json({ error: 'Tarka is for directors and the Tarka team.' }, { status: 403 });
  const s = await getSettings();
  if (s.lastScan?.at && Date.now() - Date.parse(s.lastScan.at) < MIN_GAP_MS) return NextResponse.json({ error: 'The scan ran a few minutes ago. Try again in a little while.' }, { status: 429 });
  try { return NextResponse.json(await scan({ who: user.name })); }
  catch (e) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
