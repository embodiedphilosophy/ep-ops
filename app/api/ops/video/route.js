import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { checkJobs, newRecordings, isLive } from '@/lib/ops/videopipeline';
import { setHealth } from '@/lib/ops/socialhealth';

// Every 10 minutes (vercel.json cron): finished CloudConvert jobs → Vimeo, then new Zoom recordings → trim jobs
// (lib/ops/videopipeline.js). A dry run until VIDEO_PIPELINE=live, OPS_LIVE=1 and CLOUDCONVERT_API_KEY is set.
// By hand: /api/ops/video?key=CRON_SECRET  (&dry=1)
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
  const dry = url.searchParams.get('dry') === '1' || !isLive();
  try {
    const jobs = await checkJobs({ dry });
    const recs = await newRecordings({ dry });
    console.log('Video pipeline run', JSON.stringify({ jobs, recs }));   // session titles and steps only
    const failed = (jobs.failed || 0) + recs.failed;
    const note = [recs.started && `${recs.started} recording(s) sent to be trimmed`, jobs.done && `${jobs.done} finished`, recs.not_on_calendar && `${recs.not_on_calendar} not on the calendar`].filter(Boolean).join(' · ') || (dry ? `Dry run: ${recs.ready} recording(s) ready` : 'Nothing new');
    await setHealth('job_video_pipeline', { ok: !failed, dry, waiting: recs.ready + (jobs.waiting || 0), done: recs.started + (jobs.done || 0), failed, left: jobs.still_editing || 0, note }).catch(() => {});
    return NextResponse.json({ jobs, recs });
  } catch (e) {
    console.error('Video pipeline run failed', e.message);
    await setHealth('job_video_pipeline', { ok: false, error: String(e.message).slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
