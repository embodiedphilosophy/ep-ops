import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { currentUser } from '@/lib/ops/auth';
import { forecastFor, MONTH } from '@/lib/ops/forecast';
import { todayET } from '@/lib/events';
import { logSettingChange } from '@/lib/ops/store';
import { saveFloorBasis } from '@/lib/ops/adsfloor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET /api/ops/forecast?month=YYYY-MM  (default: this month, New York time). Read only; totals only (no person's pay, no emails, no names).
// Who: a signed-in director, or `Authorization: Bearer <FORECAST_API_KEY>` for the other agents. With no FORECAST_API_KEY set, only directors get in.
// A director may add &fresh=1 to read the books again instead of the five-minute copy. Shape: docs/ops-handoff.md, "Month forecast API" (version 2: `floor` replaced `posture`).
const same = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
const no = (error, status) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req) {
  const key = process.env.FORECAST_API_KEY, auth = req.headers.get('authorization') || '';
  const viaKey = !!key && /^Bearer /.test(auth) && same(auth.slice(7), key);
  const user = viaKey ? null : await currentUser();
  if (!viaKey && !user?.director) return no(user ? 'The forecast is for directors' : 'Please sign in, or send the forecast key', user ? 403 : 401);
  const q = new URL(req.url).searchParams, month = q.get('month') || todayET().slice(0, 7);
  if (!MONTH.test(month)) return no('Month should look like 2026-11', 400);
  try {
    const f = await forecastFor(month, { fresh: !viaKey && q.get('fresh') === '1' });
    return NextResponse.json(f, { status: f.ok ? 200 : 502, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { console.error('forecast', String(e.message || e).slice(0, 200)); return no('The forecast could not be worked out just now', 500); }
}

// POST { action: 'saveFloorBasis', basis: 'bare' | 'target' }: which break-even the revenue floor uses (default the bare minimum). Directors only, signed in (the agents' key is read only). Logged on the Change Log.
export async function POST(req) {
  const user = await currentUser();
  if (!user?.director) return no(user ? 'Only directors can change this' : 'Please sign in', user ? 403 : 401);
  const b = await req.json().catch(() => ({}));
  if (b.action !== 'saveFloorBasis') return no('Unknown request', 400);
  try { const r = await saveFloorBasis(String(b.basis || ''), user.name || user.email, logSettingChange); return NextResponse.json({ ok: true, ...r }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) { if (e.user) return no(e.message, 400); console.error('floor basis', String(e.message || e).slice(0, 200)); return no('Couldn’t save that just now. Try again in a moment.', 502); }
}
