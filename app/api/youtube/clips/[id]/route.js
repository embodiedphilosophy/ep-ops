import { NextResponse, after } from 'next/server';
import { pipelineGate, fail } from '@/lib/ops/pipelineauth';
import { saveClips, pushToLibrary } from '@/lib/ops/youtube';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;   // after answering, the clips are copied to Drive for the Social library

// POST { clips: [{ start_sec, end_sec, why, opening_words, vimeo_id, link }] } or { error }: the clips job reports back
export async function POST(req, { params }) {
  const no = pipelineGate(req); if (no) return no;
  try {
    const { id } = await params;
    const set = await saveClips(id, await req.json());
    if (set.status === 'ready') { const origin = new URL(req.url).origin; after(() => pushToLibrary(id, origin).catch(e => console.error('Clips to library', e.message))); }
    return NextResponse.json({ ok: true, status: set.status });
  } catch (e) { return fail(e); }
}
