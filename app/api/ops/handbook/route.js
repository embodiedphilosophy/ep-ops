import { NextResponse } from 'next/server';
import { refreshSite } from '@/lib/ops/refresh';
import { currentUser } from '@/lib/ops/auth';
import { canEditHandbook } from '@/lib/ops/nav';
import { savePage } from '@/lib/ops/handbook';
import { ConflictError } from '@/lib/ops/store';
import { RESERVED } from '@/lib/ops/handbookmath';
import { slugify } from '@/lib/ops/mdlite';

export const dynamic = 'force-dynamic';

// POST { slug, title, order, audience, body_md, before? } → save a Handbook page (the interim lead and directors)
export async function POST(req) {
  const user = await currentUser();
  if (!user || !canEditHandbook(user)) return NextResponse.json({ error: 'Only the interim lead and the directors can edit the Handbook.' }, { status: 403 });
  const f = await req.json().catch(() => ({}));
  if (!String(f.title || '').trim()) return NextResponse.json({ error: 'Give the page a title.' }, { status: 400 });
  const slug = slugify(f.slug || f.title);
  if (!slug || RESERVED.includes(slug)) return NextResponse.json({ error: 'Pick a different title: that address is used by the Handbook itself.' }, { status: 400 });
  if (!String(f.body_md || '').trim()) return NextResponse.json({ error: 'The page is empty.' }, { status: 400 });
  try { const p = await savePage({ ...f, slug }, user, f.before || null); refreshSite(); return NextResponse.json({ ok: true, slug: p.slug, updated_at: p.updated_at }); }
  catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: 'Someone else changed this page while you were editing. Copy your words, reload, and try again.' }, { status: 409 });
    console.error('Handbook save failed', e.message);
    return NextResponse.json({ error: 'Could not save. Try again shortly.' }, { status: 502 });
  }
}
