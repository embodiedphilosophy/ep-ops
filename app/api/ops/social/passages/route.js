import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSocial } from '@/lib/ops/nav';
import { sourcesFor, contents, part, search, passageById } from '@/lib/ops/passages';

export const dynamic = 'force-dynamic';

// The passage picker (lib/ops/passages.js). mode=verse (Stotra) or any (Upadeśa); type = the post's template, for where to open.
//   GET ?mode=                         the sources offered
//   GET ?mode=&src=                    a source's contents (hymns, texts, sections, articles) and the part to open on
//   GET ?mode=&src=&group=             one part's passages (an article: its saved quotes and its text)
//   GET ?mode=&src=|all&q=             search
//   GET ?mode=&src=&id=                one passage
export async function GET(req) {
  const user = await currentUser();
  if (!canEditSocial(user)) return NextResponse.json({ error: 'Only the social team can make posts' }, { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams), mode = sp.mode === 'verse' ? 'verse' : 'any';
  try {
    if (sp.q != null && sp.q !== '') return NextResponse.json(await search(sp.src || 'all', mode, String(sp.q).slice(0, 120)));
    if (sp.id) { const p = await passageById(sp.src, sp.id, mode); return p ? NextResponse.json({ passage: p }) : NextResponse.json({ error: 'That passage isn’t there any more' }, { status: 404 }); }
    if (sp.group) return NextResponse.json(await part(sp.src, mode, sp.group));
    if (sp.src) return NextResponse.json(await contents(sp.src, mode, { type: String(sp.type || '') }));
    return NextResponse.json({ sources: sourcesFor(mode) });
  } catch (e) {
    return NextResponse.json({ error: `Couldn’t open that (${e.message})` }, { status: 502 });
  }
}
