import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { readPlain } from '@/lib/ops/store';
import { toCampaign } from '@/lib/ops/adscalendar';
import { dbReason } from '@/lib/ops/adsdb';
import { addUpload, editUpload, removeUpload, peekUploads, storage, summary, MAX_MB } from '@/lib/ops/adsuploads';

export const dynamic = 'force-dynamic';
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const who = u => u.name || u.email;

// Ad creative (Ad Campaigns › Ad creative): GET the list, the campaigns it can be for and where files are kept; POST add | edit | remove.
// Directors and the Ads role. The files themselves arrive through ./blob (straight from the browser to Blob).
export async function GET() {
  const user = await currentUser();
  if (!user || !canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const [rows, sched] = await Promise.all([peekUploads(), readPlain('Ads Schedule', { light: true }).catch(() => null)]);
    const campaigns = [...new Set((sched?.rows || []).map(r => toCampaign(r.values, r.row)).filter(c => c.campaign && !/^(ended|stopped)$/i.test(c.status)).map(c => c.campaign))];
    return NextResponse.json({ uploads: rows, counts: summary(rows), campaigns, storage: storage(), max_mb: MAX_MB, me: who(user), director: !!user.director });
  } catch (e) { return bad(`Couldn’t read the ad creative just now: ${dbReason(e)}. Try again in a minute.`, 503); }
}

export async function POST(req) {
  const user = await currentUser();
  if (!user || !canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === 'add') {
      // tests only: no Blob here, so a small picture comes inline
      if (storage() === 'inline' && typeof b.data === 'string') {
        if (b.data.length > 3_000_000) return bad('In this test setup only pictures under 2 MB can be uploaded');
        b.url = `data:${b.type};base64,${b.data}`;
      }
      return NextResponse.json({ ok: true, upload: await addUpload(b, who(user)) });
    }
    if (b.action === 'edit') return NextResponse.json({ ok: true, upload: await editUpload(String(b.id), b, who(user)) });
    if (b.action === 'remove') {
      const x = await removeUpload(String(b.id), user);
      if (x?.url?.startsWith('https://') && storage() === 'blob') await import('@vercel/blob').then(m => m.del(x.url)).catch(() => {});   // a file left behind costs a little storage, nothing more
      return NextResponse.json({ ok: true });
    }
    return bad('Unknown action');
  } catch (e) { return bad(e.message || 'That didn’t work. Try again in a moment.'); }
}
