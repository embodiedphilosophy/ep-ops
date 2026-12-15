import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSocial } from '@/lib/ops/nav';
import { readTranslations, searchConcepts, searchPassages } from '@/lib/ops/translations';

export const dynamic = 'force-dynamic';
const skipOf = v => String(v || '').split('|').map(x => x.trim()).filter(Boolean).slice(0, 200);

// The translations social posts are made from (data/translations):
//   GET ?concepts=<search>&skip=a|b            → { concepts: [{ concept, passages }], total, files, problems }
//   GET ?ids=a|b                               → { passages } (a saved post's passages)
//   GET ?passages=<search>&concept=<c>&skip=…  → { passages: [{ id, work, ref, devanagari, iast, translation, concepts, … }], … }
export async function GET(req) {
  const user = await currentUser();
  if (!canEditSocial(user)) return NextResponse.json({ error: 'Only the social team can search the translations' }, { status: 403 });
  const q = new URL(req.url).searchParams;
  try {
    const { passages, problems, files, vocab } = await readTranslations();
    const base = { total: passages.length, files, problems };
    if (q.has('ids')) { const ids = skipOf(q.get('ids')); return NextResponse.json({ ...base, passages: ids.map(id => passages.find(p => p.id === id)).filter(Boolean) }); }
    if (q.has('concepts')) return NextResponse.json({ ...base, concepts: searchConcepts(passages, q.get('concepts') || '', { skip: skipOf(q.get('skip')), vocab }) });
    return NextResponse.json({ ...base, passages: searchPassages(passages, { q: q.get('passages') || '', concept: q.get('concept') || '', skip: skipOf(q.get('skip')) }) });
  } catch (e) { console.error('Translations failed', e.message); return NextResponse.json({ error: 'Couldn’t read the translations' }, { status: 502 }); }
}
