import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSocial } from '@/lib/ops/nav';
import { suggestCoverWords } from '@/lib/ops/coverwords';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// POST { caption, title, avoid: [...] } → { options: [...] }  cover words for a Reel, suggested from its description (lib/ops/coverwords.js)
export async function POST(req) {
  const user = await currentUser();
  if (!canEditSocial(user)) return NextResponse.json({ error: 'Only the social team can make posts' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const avoid = Array.isArray(b.avoid) ? b.avoid.filter(x => typeof x === 'string').map(x => x.slice(0, 40)) : [];
  const r = await suggestCoverWords({ caption: String(b.caption || '').slice(0, 3000), title: String(b.title || '').slice(0, 150), avoid });
  return NextResponse.json({ ok: true, ...r });
}
