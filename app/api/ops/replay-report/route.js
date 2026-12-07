import { NextResponse } from 'next/server';
import { ConflictError } from '@/lib/ops/store';
import { STAGES, recordReplayStage } from '@/lib/ops/replays';

// The replay automation reporting back (Make). Each scenario calls this when its step is done:
//   "EP Zoom recording → trim + EP trailer"  stage=recording
//   "EP trimmed recording → Vimeo"           stage=vimeo
//   "EP recording → Circle player"           stage=circle, link=<the Circle post or lesson>
//   POST /api/ops/replay-report   header x-ops-key: REPLAY_REPORT_KEY   { row_id: 'E123', stage, link? }
// row_id is the session ID the website's /api/recordings/where answers with. Writes Event Details › Replay Status
// (never moves it backwards) and, for circle, Replay Link. Ops then watches for replays that don't arrive (lib/ops/replays.js).
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req) {
  const key = process.env.REPLAY_REPORT_KEY, bad = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });
  if (!key || req.headers.get('x-ops-key') !== key) return bad('unauthorized', 401);
  const b = await req.json().catch(() => ({}));
  const id = String(b.row_id || '').trim(), stage = String(b.stage || '').trim().toLowerCase(), link = String(b.link || '').trim();
  if (!id) return bad('row_id is needed (the session ID from /api/recordings/where)');
  if (!STAGES.includes(stage)) return bad(`stage must be one of ${STAGES.join(', ')}`);
  if (link && !/^https:\/\/\S+\.\S+$/.test(link)) return bad('link must be a web address');
  try {
    const r = await recordReplayStage(id, stage, link);
    return NextResponse.json(r.unchanged ? r : { ok: true, id, stage });
  } catch (e) {
    if (e.status === 404) return bad(e.message, 404);
    if (e instanceof ConflictError || e?.name === 'ConflictError') return bad('changed a moment ago, try again', 409);
    console.error('Replay report failed', e.message); return bad('couldn’t save that', 502);
  }
}
