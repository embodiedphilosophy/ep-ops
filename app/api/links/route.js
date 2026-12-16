import { NextResponse } from 'next/server';
import { loadBio } from '@/lib/ops/linkinbiodata';

export const dynamic = 'force-dynamic';

// Public and read-only: the link in bio page (embodiedphilosophy.com/links) draws from this.
// Each post: where it leads, and its picture at /api/links/image/<post id>. No captions beyond a short description, nothing private.
export async function GET() {
  try {
    const { posts, buttons } = await loadBio();
    return NextResponse.json({ buttons, posts: posts.map(({ drive, ...p }) => ({ ...p, img: `/api/links/image/${encodeURIComponent(p.id)}` })) },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' } });
  } catch (e) {
    console.error('Link in bio read failed', e.message);
    return NextResponse.json({ error: 'The posts couldn’t be read just now' }, { status: 502 });
  }
}
