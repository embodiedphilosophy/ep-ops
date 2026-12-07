import { NextResponse } from 'next/server';
import { addWaiting } from '@/lib/ops/recordingplayer';

// From the Make scenario "EP trimmed recording → Vimeo", once a recording is on Vimeo: put it on the waiting list
// for its Circle player (lib/ops/recordingplayer.js). Replaces Make's own waiting list (data store 192923).
//   POST /api/ops/recordings/waiting   header x-ops-key: RECORDINGS_KEY (the same key Make sends the website)
//   { vimeo_uri: "/videos/123", vimeo_link, meeting_id, zoom_start, sess_label, trim_label, trim_sec, confident }
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req) {
  const key = process.env.RECORDINGS_KEY;
  if (!key || req.headers.get('x-ops-key') !== key) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  try {
    return NextResponse.json({ ok: true, ...(await addWaiting(b)) });
  } catch (e) {
    const bad = /must|needed/.test(e.message);
    if (!bad) console.error('Recording waiting list failed', e.message);
    return NextResponse.json({ ok: false, error: bad ? e.message : 'couldn’t save that' }, { status: bad ? 400 : 502 });
  }
}
