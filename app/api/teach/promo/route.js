import { readPlain } from '@/lib/ops/store';
import { readImage, DRIVE_ID, driveIdOf } from '@/lib/ops/socialimages';

export const dynamic = 'force-dynamic';
const yes = v => String(v ?? '').trim().toUpperCase() === 'TRUE';

// A promo picture for teachers to share (Dec 19 2026): onboarding's "Share it with your own audience" shows and downloads them from here,
// because Google's own picture links don't load reliably for people outside EP's Google account. Only pictures that are promo in Social Media ›
// Media (words on them, or a finished design) and not hidden: they're public marketing, so no sign-in is asked. ?id= the Drive file, &download=1
export async function GET(req) {
  const url = new URL(req.url), id = String(url.searchParams.get('id') || '');
  if (!DRIVE_ID.test(id)) return new Response('Not found', { status: 404 });
  const lib = await readPlain('Image Library', { sheet: 'social', light: true }).catch(() => ({ rows: [] }));
  const row = lib.rows.map(r => r.values).find(v => (DRIVE_ID.test(v.drive_file_id || '') ? v.drive_file_id : driveIdOf(v.public_url)) === id);
  if (!row || yes(row.hidden) || !(yes(row.has_text) || String(row.type || '') === 'Design')) return new Response('Not found', { status: 404 });
  try {
    const { buf, type } = await readImage(id);
    const name = String(row.file_name || `${row.image_id || 'promo'}.jpg`).replace(/[^\w.-]+/g, '-');
    return new Response(buf, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400',
      ...(url.searchParams.get('download') ? { 'Content-Disposition': `attachment; filename="${name}"` } : {}) } });
  } catch { return new Response('That picture couldn’t be opened just now', { status: 502 }); }
}
