import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSocial } from '@/lib/ops/nav';
import { readPlain, addPlain, addPlainRows, createTab, ensureColumns } from '@/lib/ops/store';
import { driveUploadConfigured, startUpload, shareFile, ALLOWED, MAX_BYTES } from '@/lib/ops/driveupload';
import { lh3, DRIVE_ID } from '@/lib/ops/socialimages';
import { refreshSite } from '@/lib/ops/refresh';
import { todayET } from '@/lib/events';

export const dynamic = 'force-dynamic';
const SHEET = { sheet: 'social' };
export const LOG_HEAD = ['drive_file_id', 'uploaded_by', 'kind', 'file_name', 'width', 'height', 'duration', 'codec_ok', 'created_at'];
const kindOf = type => ALLOWED.image.includes(type) ? 'image' : ALLOWED.video.includes(type) ? 'video' : '';

// POST { step: 'start', name, size, type }   → { url }  the browser sends the file straight to Drive there
//      { step: 'done', id, name, kind, width, height, duration, codec_ok } → records it (Upload Log; images also join the Image Library)
export async function POST(req) {
  const user = await currentUser();
  if (!canEditSocial(user)) return NextResponse.json({ error: 'Only the social team can upload' }, { status: 403 });
  if (!driveUploadConfigured()) return NextResponse.json({ error: 'Uploads to Drive aren’t set up yet (DRIVE_UPLOAD_USER in Vercel).' }, { status: 503 });
  const b = await req.json().catch(() => ({})), who = user.name || user.email;
  try {
    if (b.step === 'start') {
      const kind = kindOf(b.type), size = Number(b.size) || 0;
      if (!kind) return NextResponse.json({ error: 'Use a JPG, PNG or WebP picture, or an MP4 or MOV video' }, { status: 400 });
      if (!size || size > MAX_BYTES[kind]) return NextResponse.json({ error: `That ${kind} is too large (limit ${MAX_BYTES[kind] / 1e6} MB)` }, { status: 413 });
      const name = String(b.name || kind).replace(/[^\w\-. ]+/g, '').trim().slice(0, 100) || kind;
      const { url } = await startUpload({ name: `${name.replace(/\.[a-z0-9]+$/i, '')}-${Date.now().toString(36)}${(name.match(/\.[a-z0-9]+$/i) || [''])[0]}`, size, type: b.type, origin: new URL(req.url).origin });
      return NextResponse.json({ ok: true, url });
    }
    if (b.step === 'done') {
      if (!DRIVE_ID.test(b.id || '')) return NextResponse.json({ error: 'Unknown file' }, { status: 400 });
      const kind = b.kind === 'video' ? 'video' : 'image';
      await shareFile(b.id);
      // "Add in bulk" registers all its files together once they're in Drive (step 'register'), so they land in the sheets in order
      if (b.defer) return NextResponse.json({ ok: true, id: b.id, kind });
      await ensureLog();
      await addPlain('Upload Log', { drive_file_id: b.id, uploaded_by: who, kind, file_name: String(b.name || '').slice(0, 100), width: b.width, height: b.height, duration: b.duration, codec_ok: b.codec_ok === false ? 'FALSE' : 'TRUE', created_at: new Date().toISOString() }, { who, ...SHEET });
      let image_id = '';
      if (kind === 'image') {
        const lib = await readPlain('Image Library', SHEET);
        image_id = `IMG-${String(Math.max(0, ...lib.rows.map(r => Number(String(r.values.image_id).match(/^IMG-(\d+)$/)?.[1]) || 0)) + 1).padStart(4, '0')}`;
        await addPlain('Image Library', { image_id, file_name: b.name, drive_file_id: b.id, public_url: lh3(b.id), folder: 'Social Uploads', type: 'Upload', drive_link: `https://drive.google.com/file/d/${b.id}/view`,
          year: todayET().slice(0, 4), reuse_ok: 'TRUE', times_used: '0', hidden: 'FALSE', tags: `uploaded by ${who}` }, { who, ...SHEET });
      }
      refreshSite();
      return NextResponse.json({ ok: true, id: b.id, image_id, kind, url: kind === 'image' ? lh3(b.id) : '', preview: `https://drive.google.com/file/d/${b.id}/view` });
    }
    if (b.step === 'register') { const r = await register(b, who); return NextResponse.json(r, { status: r.error ? 400 : 200 }); }
    return NextResponse.json({ error: 'Unknown request' }, { status: 400 });
  } catch (e) {
    console.error('Social upload failed', e.message);
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

// The Upload Log tab is made the first time it's needed
async function ensureLog() {
  try { await readPlain('Upload Log', SHEET); }
  catch { await createTab('Upload Log', LOG_HEAD, [], SHEET); }
  await ensureColumns('Upload Log', LOG_HEAD, SHEET);
}

// "Add in bulk": the files just put in Drive, in the order they were arranged, with the details they share.
// Pictures → Image Library rows (reuse OK, no words on them); every file → an Upload Log row (the Video library reads it).
// A set name keeps them together: set_order is each file's place in it, counting on from what the set already holds.
const clean = (x, n = 120) => String(x ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
async function register(b, who) {
  const files = (Array.isArray(b.files) ? b.files : []).filter(f => DRIVE_ID.test(f?.id || '')).slice(0, 100);
  if (!files.length) return { error: 'No files to add' };
  const m = b.meta || {}, set_name = clean(m.set_name, 80), program = clean(m.program), deity = clean(m.deity), style = clean(m.style), style_family = clean(m.style_family);
  await ensureLog();
  await ensureColumns('Upload Log', ['set_name', 'set_order', 'program'], SHEET);
  await ensureColumns('Image Library', ['set_name', 'set_order'], SHEET);
  const [lib, log] = await Promise.all([readPlain('Image Library', SHEET), readPlain('Upload Log', SHEET)]);
  const start = set_name ? Math.max(0, ...[...lib.rows, ...log.rows].filter(r => String(r.values.set_name || '').trim() === set_name).map(r => Number(r.values.set_order) || 0)) : 0;
  let n = Math.max(0, ...lib.rows.map(r => Number(String(r.values.image_id).match(/^IMG-(\d+)$/)?.[1]) || 0));
  const now = new Date().toISOString(), year = todayET().slice(0, 4), pics = [], logs = [], out = [];
  files.forEach((f, i) => {
    const kind = f.kind === 'video' ? 'video' : 'image', name = clean(f.name, 100), set_order = set_name ? String(start + i + 1) : '';
    logs.push({ drive_file_id: f.id, uploaded_by: who, kind, file_name: name, width: f.width, height: f.height, duration: f.duration, codec_ok: f.codec_ok === false ? 'FALSE' : 'TRUE', created_at: now, set_name, set_order, program });
    let image_id = '';
    if (kind === 'image') {
      image_id = `IMG-${String(++n).padStart(4, '0')}`;
      pics.push({ image_id, file_name: name, drive_file_id: f.id, public_url: lh3(f.id), folder: 'Social Uploads', type: 'Upload', drive_link: `https://drive.google.com/file/d/${f.id}/view`,
        year, reuse_ok: 'TRUE', has_text: 'FALSE', times_used: '0', hidden: 'FALSE', width: f.width, height: f.height, program, deity, style, style_family, set_name, set_order,
        category: deity ? 'Deities' : '', tags: [`uploaded by ${who}`, set_name, program].filter(Boolean).join(', ') });
    }
    out.push({ id: f.id, kind, image_id, set_order });
  });
  const label = `${files.length} file${files.length === 1 ? '' : 's'} added in bulk${set_name ? ` (${set_name})` : ''}`;
  await addPlainRows('Upload Log', logs, { who, ...SHEET, label });
  if (pics.length) await addPlainRows('Image Library', pics, { who, ...SHEET, label });
  refreshSite();
  return { ok: true, files: out, set_name };
}
