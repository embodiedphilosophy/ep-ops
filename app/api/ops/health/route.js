import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { isDirectorOrGM } from '@/lib/ops/nav';
import { getHealth } from '@/lib/ops/health';

export const dynamic = 'force-dynamic';

// POST → run the health check again now (the "Check again" button). Matt and directors only; reads only.
export async function POST() {
  const user = await currentUser();
  if (!user || !isDirectorOrGM(user)) return NextResponse.json({ error: 'Only the interim lead and the directors can run the health check.' }, { status: 403 });
  const h = await getHealth({ fresh: true });
  return NextResponse.json({ ok: true, at: h.at, level: h.level });
}
