import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSocial } from '@/lib/ops/nav';
import { verses, searchVerses, recordCheck } from '@/lib/ops/stotra';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';

// GET ?q=…  verses of Song of Sādhana for the Stotra post (set-aside ones left out), with whether each has been checked
export async function GET(req) {
  const user = await currentUser();
  if (!canEditSocial(user)) return NextResponse.json({ error: 'Only the social team can make posts' }, { status: 403 });
  try {
    const { book, list } = await verses();
    const q = new URL(req.url).searchParams.get('q') || '';
    const found = searchVerses(list, q).slice(0, 60);
    return NextResponse.json({ work: book.work, url: book.url, verses: found, checked: list.filter(v => v.checked).length, total: list.length, canCheck: !!user.director });
  } catch (e) {
    return NextResponse.json({ error: `Couldn’t open Song of Sādhana (${e.message})` }, { status: 502 });
  }
}

// POST { id, status: 'checked' | 'set aside' | 'unchecked', devanagari?, note? }  directors only
export async function POST(req) {
  const user = await currentUser();
  if (!user?.director) return NextResponse.json({ error: 'Only a director can check a verse' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (!['checked', 'set aside', 'unchecked'].includes(b.status)) return NextResponse.json({ error: 'Unknown request' }, { status: 400 });
  if (b.status === 'checked' && !String(b.devanagari || '').trim()) return NextResponse.json({ error: 'The Devanāgarī can’t be empty' }, { status: 400 });
  try {
    const verse = await recordCheck(String(b.id || ''), b.status, { devanagari: b.devanagari, note: b.note, who: user.name || user.email });
    refreshSite();
    return NextResponse.json({ ok: true, verse });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: e.name === 'ConflictError' ? 409 : 400 });
  }
}
