import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { quizPicture } from '@/lib/ops/reportdata';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Ads › Quiz: who takes the Practice Report quiz, as anonymous counts. Directors and the Ads role, like the rest of Ads; everyone else gets 403. READ ONLY, and every answer is JSON, whatever goes wrong.
// GET [?f=30|90|365|all]  → lib/ops/reportdata.js quizPicture: the results, every question (and how each result answered), over time, where they come from, and a few statements written by code.
//   Not connected → { connected:false, reason, todo }. Could not be read → { connected:true, ok:false, error } with the address of the database never in it. The quiz database itself is only ever read in reportdata.js.
export async function GET(req) {
  try {
    const user = await currentUser();
    if (!canAds(user)) return NextResponse.json({ error: 'Ads is for directors and the Ads role' }, { status: 403 });
    return NextResponse.json(await quizPicture(new URL(req.url).searchParams.get('f') || '90'));
  } catch (e) {
    console.error('Quiz read failed', String(e?.message).replace(/postgres(ql)?:\/\/\S+/gi, '').slice(0, 120));
    return NextResponse.json({ connected: true, ok: false, error: 'The quiz answers couldn’t be read just now. Try again in a moment.' }, { status: 502 });
  }
}
