import { NextResponse } from 'next/server';
import { pipelineGate, fail } from '@/lib/ops/pipelineauth';
import { saveClips } from '@/lib/ops/youtube';

export const dynamic = 'force-dynamic';

// POST { clips: [{ start_sec, end_sec, why, opening_words, vimeo_id, link }] } or { error }: the clips job reports back
export async function POST(req, { params }) {
  const no = pipelineGate(req); if (no) return no;
  try {
    const { id } = await params;
    const set = await saveClips(id, await req.json());
    return NextResponse.json({ ok: true, status: set.status });
  } catch (e) { return fail(e); }
}
