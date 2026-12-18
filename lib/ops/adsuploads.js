// Ad creative (Dec 18 2026, Jake: "a place for me to upload ad creative for Matt to use in ads"). Pictures and videos uploaded in
// Ad Campaigns › Ad creative, kept in Vercel Blob (the same ep-media store as teacher uploads), listed in the ads database
// (table ads_uploads, lib/ops/adsstore.js). Whoever builds the ads sees what is new, can choose an uploaded picture straight from a
// campaign draft's picture step (it is cut to Meta's four sizes like any other) and marks each one used or set aside.
// Tested by scripts/ops-test/ads-uploads.mjs (PGlite, no network).
import { createRow, getRow, listRows, peekRows, updateRow, deleteRow } from './adsstore.js';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
export const MAX_MB = { image: 30, video: 500 };
export const STATUS = { new: 'New', used: 'Used', set_aside: 'Set aside' };
export const BLOB_PREFIX = 'ads-creative/';

const str = (v, n = 300) => String(v ?? '').trim().slice(0, n);
const int = v => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
export const kindOfType = t => (IMAGE_TYPES.includes(t) ? 'image' : VIDEO_TYPES.includes(t) ? 'video' : '');

// Where files can be kept here: Vercel Blob in production; in tests a small picture is kept inline (ADS_TEST_BLOB=inline); else nowhere
export const storage = () => (process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : process.env.ADS_TEST_BLOB === 'inline' ? 'inline' : 'none');

// A file's address must be one we keep: the Blob store, or (tests only) an inline picture
export function okUrl(url) {
  const u = String(url || '');
  if (/^data:image\/(jpeg|png|webp);base64,/.test(u)) return storage() === 'inline';
  try { const x = new URL(u); return x.protocol === 'https:' && /\.blob\.vercel-storage\.com$/.test(x.hostname) && x.pathname.startsWith(`/${BLOB_PREFIX}`); } catch { return false; }
}

export async function addUpload({ name, kind, url, size_bytes, width, height, for_campaign, note }, by) {
  if (!['image', 'video'].includes(kind)) throw new Error('Upload a picture (JPEG, PNG or WebP) or a video (MP4, MOV or WebM).');
  if (!okUrl(url)) throw new Error('That file didn’t arrive in Ops’ storage. Try uploading it again.');
  return createRow('uploads', { name: str(name, 160) || (kind === 'video' ? 'Video' : 'Picture'), kind, url, size_bytes: int(size_bytes), width: int(width), height: int(height),
    for_campaign: str(for_campaign, 160), note: str(note, 1000), status: 'new', uploaded_by: str(by, 120) });
}

// What may change after upload: the name, the campaign it's for, the note, and its status (used needs where)
export async function editUpload(id, patch, by) {
  const x = await getRow('uploads', id); if (!x) throw new Error('That upload isn’t here any more.');
  const p = {};
  if (patch.name !== undefined) p.name = str(patch.name, 160) || x.name;
  if (patch.for_campaign !== undefined) p.for_campaign = str(patch.for_campaign, 160);
  if (patch.note !== undefined) p.note = str(patch.note, 1000);
  if (patch.status !== undefined) {
    if (!STATUS[patch.status]) throw new Error('Unknown status');
    p.status = patch.status;
    if (patch.status === 'used') { p.used_in = str(patch.used_in, 200) || x.used_in || x.for_campaign; p.used_by = str(by, 120); p.used_at = new Date().toISOString(); }
    if (patch.status === 'new') Object.assign(p, { used_in: '', used_by: '', used_at: null });
  }
  return updateRow('uploads', id, p);
}

// Remove: only the person who uploaded it or a director. The file itself is deleted from Blob by the route.
export async function removeUpload(id, user) {
  const x = await getRow('uploads', id); if (!x) return null;
  if (!user?.director && x.uploaded_by !== user?.name) throw new Error('Only the person who uploaded it, or a director, can remove it.');
  await deleteRow('uploads', id);
  return x;
}

export const listUploads = () => listRows('uploads', {}, { limit: 400 });
// The check page and the draft picker only look: before anyone uploads, there is no table and nothing is made
export const peekUploads = () => peekRows('uploads', {}, { limit: 400 }).catch(() => []);

// A draft picked an uploaded picture: mark it used in that campaign (unless already marked)
export async function markUsed(id, campaign, by) {
  const x = await getRow('uploads', id);
  if (x && x.status === 'new') await updateRow('uploads', id, { status: 'used', used_in: str(campaign, 200), used_by: str(by, 120), used_at: new Date().toISOString() });
  return x;
}

// For the page: counts per status, and each upload's campaign shown as the plan names it
export function summary(rows) {
  const counts = { new: 0, used: 0, set_aside: 0 };
  for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  return counts;
}
