import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { isStaff } from '@/lib/ops/nav';
import { readPlain } from '@/lib/ops/store';
import { readVideoPiece, DRIVE_ID } from '@/lib/ops/socialimages';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// GET ?id=<Drive file id>  a video from the Social video library (the Upload Log), played from this address so the Reel maker
// can draw cover stills from it. Answers in pieces of at most 4 MB (Range requests), as video players ask anyway.
export async function GET(req) {
  const user = await currentUser();
  if (!isStaff(user)) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!DRIVE_ID.test(id)) return NextResponse.json({ error: 'Unknown video' }, { status: 400 });
  // Only videos the Social Engine knows: the library, read fresh if a video uploaded a moment ago isn't in the cached read yet
  const known = async light => (await readPlain('Upload Log', { sheet: 'social', light }).catch(() => ({ rows: [] }))).rows.some(r => r.values.drive_file_id === id && r.values.kind === 'video');
  if (!(await known(true)) && !(await known(false))) return NextResponse.json({ error: 'Not a Social Engine video' }, { status: 404 });
  try {
    const up = await readVideoPiece(id, req.headers.get('range') || '');
    if (!up.ok) return NextResponse.json({ error: `Drive didn’t send the video (${up.status})` }, { status: 502 });
    const headers = { 'Content-Type': up.headers.get('content-type') || 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' };
    for (const h of ['content-range', 'content-length']) if (up.headers.get(h)) headers[h] = up.headers.get(h);
    return new NextResponse(up.body, { status: up.status === 206 ? 206 : 200, headers });
  } catch (e) {
    console.error('Social video read failed', e.message);
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
