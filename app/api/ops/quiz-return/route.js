import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { QUIZ_DAYS } from '@/lib/ops/quizadmin';
import { loadQuizReturn } from '@/lib/ops/quizreturn';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Quiz › Return on quiz ads (lib/ops/quizreturn.js). Directors and the Ads role, like the rest of the Quiz page. Read only; totals only, never a person.
// GET ?days=7|30|90|365 (default 30)
export async function GET(req) {
  const user = await currentUser();
  if (!canAds(user)) return NextResponse.json({ error: 'The Quiz page is for directors and the Ads role' }, { status: 403 });
  const d = Number(new URL(req.url).searchParams.get('days'));
  try { return NextResponse.json(await loadQuizReturn({ days: QUIZ_DAYS.includes(d) ? d : 30 })); }
  catch (e) { console.error('Quiz return read failed', String(e?.message || e).slice(0, 120)); return NextResponse.json({ ok: false, note: 'The return on quiz ads couldn’t be worked out just now. Try again in a moment.' }, { status: 502 }); }
}
