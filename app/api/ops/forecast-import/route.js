import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { summarise, MAX_BYTES } from '@/lib/ops/forecastgusto';
import { saveTotals } from '@/lib/ops/forecastimport';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// POST { csv } (directors only): Gusto's Contractor payments report. It is read in memory and only per-month TOTALS are kept (month, total, per-session part, hourly part, number of payments, number of
// different people paid, pending, last payment date). No name, payment method or bank digits is stored, logged or returned. Importing a month again replaces it. Canceled and failed payments are left out.
export async function POST(req) {
  const user = await currentUser();
  if (!user?.director) return bad(user ? 'Only directors import payments' : 'Please sign in again', user ? 403 : 401);
  const text = await req.text().catch(() => '');
  if (text.length > MAX_BYTES * 1.2) return bad('That file is too large for a payments report.');
  let b = {};
  try { b = JSON.parse(text); } catch { return bad('Choose the Gusto report file to import.'); }
  const r = summarise(b.csv);
  if (!r.ok) return bad(r.error);
  try {
    const saved = await saveTotals(r.months, user.name || user.email);
    refreshSite();
    return NextResponse.json({ ok: true, ...saved, skipped: r.skipped, months: r.months });
  } catch (e) { console.error('forecast-import', String(e.message || e).slice(0, 120)); return bad('Couldn’t save the totals just now. Try again in a moment.', 502); }
}
