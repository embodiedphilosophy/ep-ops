import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { writeForecastTab } from '@/lib/ops/forecastsheet';

// Every day (vercel.json): puts the month forecast on the "Forecast (Ops)" tab of the Revenue & Metrics sheet, for chat agents that read Google Sheets.
// OFF unless FORECAST_SHEET_WRITE=live: otherwise it only says what it WOULD write and changes nothing. It never touches Meta, Kit, email or any other tab.
//   ?dry=1 (or ?preview=1)  works out the rows and writes nothing, whatever the switch says. By hand: /api/ops/forecast-sheet?key=CRON_SECRET
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const preview = url.searchParams.get('dry') === '1' || url.searchParams.get('preview') === '1';
  if (!preview && !jobsHere()) return NextResponse.json(SKIPPED);
  try {
    return NextResponse.json(await writeForecastTab({ who: 'forecast job', dry: preview }));
  } catch (e) { console.error('forecast-sheet', String(e.message || e).slice(0, 200)); return NextResponse.json({ error: 'The forecast tab could not be updated just now' }, { status: 500 }); }
}
