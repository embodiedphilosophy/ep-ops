// Ad creative (Dec 18 2026, Jake: "a place for me to upload ad creative for Matt to use in ads"). Pictures and videos uploaded in
// Ad Campaigns › Ad creative, kept in Vercel Blob (the same ep-media store as teacher uploads), listed in the ads database
// (table ads_uploads, lib/ops/adsstore.js). Whoever builds the ads sees what is new, can choose an uploaded picture straight from a
// campaign draft's picture step (it is cut to Meta's four sizes like any other) and marks each one used or set aside.
// Tested by scripts/ops-test/ads-uploads.mjs (PGlite, no network).
import { createRow, getRow, listRows, peekRows, updateRow, deleteRow } from './adsstore.js';

// What each upload is for (Dec 19 2026, Jake): a category of campaign, then the course or program within it. The four standing
// categories are below; staff can add categories and courses, kept in the ads settings table (key 'creative_sorting').
// nav = how the Ad creative menu names it. Courses listed here are always offered; ones already used on an upload are offered too.
export const CATEGORIES = [
  { name: 'Pay What You Can', nav: 'Pay What You Can', courses: ['Embodied Anatomy', 'The Inner Saboteur', 'Introduction to Sanskrit Chanting', 'Subtle Body Anatomy', 'Subtle Alignment', 'Breath Mechanics', 'Dream Yoga', 'Tibetan Book of the Dead', 'Sāṁkhyakārikā & Yoga Sūtras'] },
  { name: 'Lead Campaign', nav: 'Lead Campaigns', courses: ['Practice Report'] },
  { name: 'Membership Drive', nav: 'Membership Programs', courses: [] },
  { name: 'Flagship Launch', nav: 'Flagship Launch', courses: ['Sādhana School season', 'Wisdom School year'] },   // a season of Sādhana School, a full year of Wisdom School
  { name: 'Special Event', nav: 'Special Events', courses: ['Meditation Resolution'] },
];
const SORT_KEY = 'creative_sorting';

// Uploads made before categories existed carry only a plan campaign ("PWYC 2: Embodied Anatomy", "Meditation Resolution (MR27)"):
// worked out from that when shown, never written back
export function sortOf(u) {
  if (u.category) return { category: u.category, course: u.course || '' };
  const c = String(u.for_campaign || '').trim();
  if (/^pwyc\b/i.test(c)) return { category: 'Pay What You Can', course: c.replace(/^pwyc\s*\d*\s*[:·-]?\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim() };
  if (/practice report|quiz/i.test(c)) return { category: 'Lead Campaign', course: 'Practice Report' };
  if (/meditation resolution/i.test(c)) return { category: 'Special Event', course: 'Meditation Resolution' };
  return { category: '', course: c };
}

// The categories and their courses, as offered on the page: the standing ones, the ones staff added, and any already on an upload
export async function readSorting(rows = []) {
  let extra = { categories: [], courses: {} };
  try { const r = (await peekRows('settings', { key: SORT_KEY }, { limit: 1 }))[0]; if (r?.value) extra = { categories: r.value.categories || [], courses: r.value.courses || {} }; } catch { /* nothing added yet */ }
  const out = CATEGORIES.map(c => ({ name: c.name, nav: c.nav, standing: true, courses: [...c.courses] }));
  const find = name => out.find(c => c.name.toLowerCase() === String(name).toLowerCase());
  for (const name of extra.categories) if (name && !find(name)) out.push({ name, nav: name, standing: false, courses: [] });
  const add = (cat, course) => { const c = find(cat); if (c && course && !c.courses.some(x => x.toLowerCase() === course.toLowerCase())) c.courses.push(course); };
  for (const [cat, list] of Object.entries(extra.courses)) for (const course of list || []) add(cat, course);
  for (const u of rows) { const s = sortOf(u); if (s.category && !find(s.category)) out.push({ name: s.category, nav: s.category, standing: false, courses: [] }); add(s.category, s.course); }
  return out;
}

// Add a category, or a course or program within one
export async function addSorting({ category, course }, by) {
  const cat = str(category, 80), crs = str(course, 120);
  if (!cat) throw new Error('Give the category a name.');
  const row = (await listRows('settings', { key: SORT_KEY }))[0];
  const v = { categories: [...(row?.value?.categories || [])], courses: { ...(row?.value?.courses || {}) } };
  const standing = CATEGORIES.find(c => c.name.toLowerCase() === cat.toLowerCase());
  const name = standing?.name || v.categories.find(c => c.toLowerCase() === cat.toLowerCase()) || cat;
  if (!standing && !v.categories.includes(name)) v.categories.push(name);
  if (crs) { const list = v.courses[name] || []; if (!list.some(x => x.toLowerCase() === crs.toLowerCase())) v.courses[name] = [...list, crs]; }
  if (row) await updateRow('settings', row.id, { value: v, updated_by: str(by, 120) }); else await createRow('settings', { key: SORT_KEY, value: v, updated_by: str(by, 120) });
  return { category: name, course: crs };
}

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

export async function addUpload({ name, kind, url, size_bytes, width, height, for_campaign, note, category, course }, by, { needSort = false } = {}) {
  if (!['image', 'video'].includes(kind)) throw new Error('Upload a picture (JPEG, PNG or WebP) or a video (MP4, MOV or WebM).');
  if (!okUrl(url)) throw new Error('That file didn’t arrive in Ops’ storage. Try uploading it again.');
  if (needSort && (!str(category) || !str(course))) throw new Error('Choose a category and a course or program before uploading.');
  return createRow('uploads', { name: str(name, 160) || (kind === 'video' ? 'Video' : 'Picture'), kind, url, size_bytes: int(size_bytes), width: int(width), height: int(height),
    for_campaign: str(for_campaign, 160), category: str(category, 80), course: str(course, 120), note: str(note, 1000), status: 'new', uploaded_by: str(by, 120) });
}

// From the Media library (Dec 19 2026, Jake: "the new ones in 4 placements to Ads Promo"): pictures already in Social Media › Media, copied
// into Ad creative for a campaign. Each is read from Drive at full size and kept in Blob like an upload; one already copied (same Drive file)
// is left alone. pics: [{ drive_id, name, width, height }] → { added: [names], already: [names], failed: [{ name, why }] }
export async function fromLibrary(pics, forCampaign, by, { read, put } = {}) {
  const have = new Set((await listUploads().catch(() => [])).map(u => String(u.note || '').match(/Drive file ([A-Za-z0-9_-]{20,})/)?.[1]).filter(Boolean));
  const out = { added: [], already: [], failed: [] };
  for (const p of pics) {
    if (have.has(p.drive_id)) { out.already.push(p.name); continue; }
    try {
      const { buf, type } = await read(p.drive_id);
      if (!IMAGE_TYPES.includes(type)) throw new Error('not a JPEG, PNG or WebP picture');
      const url = await put(`${BLOB_PREFIX}${String(p.name).toLowerCase().replace(/[^a-z0-9.]+/g, '-')}`, Buffer.from(buf), type);
      await addUpload({ name: String(p.name).replace(/\.[a-z0-9]+$/i, ''), kind: 'image', url, size_bytes: buf.byteLength, width: p.width, height: p.height,
        for_campaign: forCampaign, note: `From the Media library (Drive file ${p.drive_id})` }, by);
      have.add(p.drive_id); out.added.push(p.name);
    } catch (e) { out.failed.push({ name: p.name, why: e.message }); }
  }
  return out;
}

// What may change after upload: the name, the campaign it's for, the note, and its status (used needs where)
export async function editUpload(id, patch, by) {
  const x = await getRow('uploads', id); if (!x) throw new Error('That upload isn’t here any more.');
  const p = {};
  if (patch.name !== undefined) p.name = str(patch.name, 160) || x.name;
  if (patch.for_campaign !== undefined) p.for_campaign = str(patch.for_campaign, 160);
  if (patch.category !== undefined) p.category = str(patch.category, 80);
  if (patch.course !== undefined) p.course = str(patch.course, 120);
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
