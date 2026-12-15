import { NextResponse } from 'next/server';
import { saveReply } from '@/lib/ops/facultyplan';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';

// Public: a teacher's reply to a Faculty planning invitation (their topic and every date they could teach, or the Mondays they can't make).
// The signed token in the link is the only key. POST { token, topic?, own_title?, own_note?, dates: [YYYY-MM-DD], note?, decline? }
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const base = process.env.OPS_URL || new URL(req.url).origin;
  try { const r = await saveReply(b.token, { topic: b.topic, own_title: b.own_title, own_note: b.own_note, dates: Array.isArray(b.dates) ? b.dates.map(String) : [], note: b.note, decline: !!b.decline }, base); refreshSite(); return NextResponse.json({ ok: true, declined: !!r.declined }); }
  catch (e) { console.error('Offer reply failed', e.message); return NextResponse.json({ error: /^Sheets|^Google/.test(e.message) ? 'Something went wrong saving that. Please try again in a minute.' : e.message }, { status: 400 }); }
}
