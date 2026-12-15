import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { listArticles, importBatch, finishImport, ARCHIVE } from '@/lib/ops/tarkaimport';
import { setSetting, getSettings } from '@/lib/ops/tarka';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// The one-off import of the old site's articles (Tarka › Archive, directors). Run again at any time: it refreshes what the pages say
// and keeps what staff did. The page drives it in steps so no single call runs long:
//   POST { step: 'list' }                       → { total } (the article addresses, saved for the next steps)
//   POST { step: 'batch', offset, size }        → { saved, added, failed[] }
//   POST { step: 'finish', failed }             → marks reposts (-2 addresses), records the run
export async function POST(req) {
  const user = await currentUser();
  if (!user?.director) return NextResponse.json({ error: 'Only directors run the archive import.' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  try {
    if (b.step === 'list') {
      const items = await listArticles();
      if (!items.length) throw new Error(`No articles found at ${ARCHIVE()}. Is the archive site up?`);
      await setSetting('importList', items);
      return NextResponse.json({ total: items.length });
    }
    if (b.step === 'batch') {
      const items = (await getSettings()).importList || [];
      const off = Math.max(0, +b.offset || 0), size = Math.min(25, Math.max(1, +b.size || 15));
      return NextResponse.json({ ...(await importBatch(items.slice(off, off + size))), next: off + size < items.length ? off + size : null, total: items.length });
    }
    if (b.step === 'finish') {
      const reposts = await finishImport();
      const s = await getSettings();
      const run = { at: new Date().toISOString(), by: user.name, total: (s.importList || []).length, failed: (b.failed || []).slice(0, 100) };
      await setSetting('lastImport', run);
      return NextResponse.json({ ...run, reposts });
    }
    return NextResponse.json({ error: 'Unknown step' }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}
