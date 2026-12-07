import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { lateStarts, chop, isLive } from '@/lib/ops/videopipeline';
import { setHealth } from '@/lib/ops/socialhealth';

// Daily (vercel.json cron): new Vimeo uploads with a late start are chopped (lib/ops/videopipeline.js).
// By hand, one video: /api/ops/video/late-starts?key=CRON_SECRET&video=<Vimeo id>&start=<seconds where the session begins>
// A dry run until VIDEO_PIPELINE=live, OPS_LIVE=1 and CLOUDCONVERT_API_KEY is set (&dry=1 for one by hand).
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
  const dry = url.searchParams.get('dry') === '1' || !isLive();
  try {
    if (url.searchParams.get('video')) return NextResponse.json(await chop(url.searchParams.get('video'), url.searchParams.get('start'), { dry }));
    const r = await lateStarts({ dry });
    console.log('Late starts run', JSON.stringify(r));
    await setHealth('job_video_late_starts', { ok: !r.failed, dry, waiting: r.checked, done: r.chopped, failed: r.failed, left: 0, note: `${r.checked} new upload(s) checked, ${r.chopped} chopped` }).catch(() => {});
    return NextResponse.json(r);
  } catch (e) {
    console.error('Late starts run failed', e.message);
    await setHealth('job_video_late_starts', { ok: false, error: String(e.message).slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
