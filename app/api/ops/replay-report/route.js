import { NextResponse } from 'next/server';
import { loadCalendar } from '@/lib/calendar';
import { updateRow, ensureColumns, TABLES, ConflictError } from '@/lib/ops/store';
import { refreshSite } from '@/lib/ops/refresh';
import { STAGES, parseStatus, statusText } from '@/lib/ops/replays';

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
    const ev = (await loadCalendar({ fresh: true, includeCancelled: true })).find(e => e.sched_id === id);
    if (!ev) return bad(`${id} isn’t on the Master Schedule`, 404);
    const cur = parseStatus(ev.replay_status), changes = {};
    if (STAGES.indexOf(stage) >= STAGES.indexOf(cur.stage)) changes['Replay Status'] = statusText(stage);
    if (stage === 'circle' && link) changes['Replay Link'] = link;
    if (!Object.keys(changes).length) return NextResponse.json({ ok: true, unchanged: true });
    await ensureColumns(TABLES.details.title, ['Replay Link', 'Replay Status'], { headerRow: TABLES.details.headerRow });
    const before = { 'Replay Status': ev.replay_status || '', ...('Replay Link' in changes ? { 'Replay Link': ev.replay_link || '' } : {}) };
    await updateRow('details', id, changes, { before, who: 'Make (replay automation)' });
    refreshSite();
    return NextResponse.json({ ok: true, id, stage });
  } catch (e) {
    if (e instanceof ConflictError || e?.name === 'ConflictError') return bad('changed a moment ago, try again', 409);
    console.error('Replay report failed', e.message); return bad('couldn’t save that', 502);
  }
}
