import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { currentUser } from '@/lib/ops/auth';
import { isStaff } from '@/lib/ops/nav';
import { ensureEmbeddable, checkEmbed, sweepEmbeds, fixOn } from '@/lib/ops/vimeoembed';
import { setHealth } from '@/lib/ops/socialhealth';

// Makes sure every Vimeo video the website embeds plays there (lib/ops/vimeoembed.js).
//   Daily (vercel.json cron): the sweep over every video id on the sheets.
//   By hand, one video: /api/ops/vimeo-embed?key=CRON_SECRET&video=<Vimeo id or link>[&host=<preview>-embodied-philosophy.vercel.app][&dry=1]
//   From Ops (signed in staff): POST { video, hosts?: [preview hosts], check?: true }
// Fixes unless VIMEO_EMBED_FIX=off. It never makes a video public on vimeo.com.
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const dry = url.searchParams.get('dry') === '1' || !fixOn();
  try {
    if (url.searchParams.get('video')) return NextResponse.json(await ensureEmbeddable(url.searchParams.get('video'), { hosts: url.searchParams.getAll('host'), dry }));
    if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
    const r = await sweepEmbeds({ dry });
    console.log('Vimeo embed sweep', JSON.stringify({ checked: r.checked, fixed: r.fixed.length, needsFix: r.needsFix.length, failed: r.failed.length }));
    await setHealth('job_vimeo_embed', { ok: !r.failed.length, dry, waiting: r.checked, done: r.fixed.length, failed: r.failed.length, left: r.needsFix.length,
      note: `${r.checked} video(s) checked, ${r.fixed.length} fixed${r.needsFix.length ? `, ${r.needsFix.length} need fixing (dry run)` : ''}` }).catch(() => {});
    return NextResponse.json(r);
  } catch (e) {
    console.error('Vimeo embed run failed', e.message);
    await setHealth('job_vimeo_embed', { ok: false, error: String(e.message).slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req) {
  const user = await currentUser();
  if (!isStaff(user)) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  try {
    const hosts = Array.isArray(b.hosts) ? b.hosts : [];
    return NextResponse.json({ ok: true, ...(b.check ? await checkEmbed(b.video, { hosts }) : await ensureEmbeddable(b.video, { hosts })) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: /isn’t a Vimeo/.test(e.message) ? 400 : 502 });
  }
}
