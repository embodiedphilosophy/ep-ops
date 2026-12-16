import { NextResponse } from 'next/server';
import { loadBio } from '@/lib/ops/linkinbiodata';
import { readThumb } from '@/lib/ops/socialimages';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Public: the picture of one post that is on the link in bio grid (only those, never any other Drive file)
export async function GET(req, { params }) {
  const { id } = await params;
  try {
    const post = (await loadBio()).posts.find(p => p.id === id);
    if (!post) return NextResponse.json({ error: 'Not on the grid' }, { status: 404 });
    const { buf, type } = await readThumb(post.drive, 640);
    return new NextResponse(buf, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400, s-maxage=604800' } });
  } catch (e) {
    console.error('Link in bio picture failed', e.message);
    return NextResponse.json({ error: 'The picture couldn’t be read' }, { status: 502 });
  }
}
