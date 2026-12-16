import { NextResponse, after } from 'next/server';
import { pipelineGate, fail } from '@/lib/ops/pipelineauth';
import { saveRecaption, pushToLibrary } from '@/lib/ops/youtube';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;   // the corrected clip then replaces the old one in the Social library

// POST { index, vimeo_id, link, captions, crop_x } or { index, error }: a clip rendered again with corrected captions
export async function POST(req, { params }) {
  const no = pipelineGate(req); if (no) return no;
  try {
    const { id } = await params;
    const b = await req.json();
    const set = await saveRecaption(id, b);
    if (!b.error) { const origin = new URL(req.url).origin; after(() => pushToLibrary(id, origin).catch(e => console.error('Clips to library', e.message))); }
    return NextResponse.json({ ok: true, status: set.status });
  } catch (e) { return fail(e); }
}
