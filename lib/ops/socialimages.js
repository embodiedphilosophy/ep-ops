// Pictures for social posts. Make publishes from Google Drive (it downloads the file named in a post's
// image_url). New pictures (uploads and crops) are saved straight to Drive into the "EP Social – Dashboard
// images" folder, as the Workspace user in DRIVE_UPLOAD_USER (domain-wide delegation, the same way
// lib/ops/driveupload.js saves uploads: a service account has no Drive space of its own). Reading a picture at
// full size (the crop tool, ads) tries its public lh3 link, then Drive as that user.
// The Make scenario "EP Social: Dashboard images ↔ Drive" (SOCIAL_IMAGES_HOOK) is only a fallback now: used when
// DRIVE_UPLOAD_USER isn't set, and to read older pictures this app didn't save (drive.file only sees its own files).
// Vercel: DRIVE_UPLOAD_USER; optional SOCIAL_IMAGES_FOLDER_ID (defaults to the Dashboard images folder)
import { delegatedToken } from '../google';
import { withUploadFolder } from './driveupload';

const DRIVE = () => process.env.DRIVE_API_BASE || 'https://www.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = () => process.env.SOCIAL_IMAGES_FOLDER_ID || '1JTNNgL8YI-OVH8IpF98usQiTpCU8a_NI';
const driveDirect = () => !!process.env.DRIVE_UPLOAD_USER;
const driveToken = () => delegatedToken(SCOPE, process.env.DRIVE_UPLOAD_USER.trim());
const HOOK = () => process.env.SOCIAL_IMAGES_HOOK;
export const lh3 = id => `https://lh3.googleusercontent.com/d/${id}`;
export const DRIVE_ID = /^[A-Za-z0-9_-]{20,80}$/;
export const driveIdOf = url => (String(url || '').match(/\/d\/([A-Za-z0-9_-]{20,})/) || [])[1] || (String(url || '').match(/[?&]id=([A-Za-z0-9_-]{20,})/) || [])[1] || '';

const sniff = buf => {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  return '';
};

async function viaMake(payload) {
  if (!HOOK()) throw new Error('Picture uploads aren’t set up yet: SOCIAL_IMAGES_HOOK is missing in Vercel');
  const res = await fetch(HOOK(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), cache: 'no-store', signal: AbortSignal.timeout(40000) });
  if (!res.ok) throw new Error(`Make answered ${res.status}`);
  return res;
}

// A Drive picture at full size → { buf, type }. Public files come straight from Google; others from Drive as
// DRIVE_UPLOAD_USER, then (older pictures this app didn't save) through Make.
export async function readImage(id) {
  try {
    const res = await fetch(`${lh3(id)}=w2400`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    const buf = res.ok ? await res.arrayBuffer() : null;
    if (buf && sniff(buf)) return { buf, type: sniff(buf) };
  } catch {}
  if (driveDirect()) {
    try {
      const res = await fetch(`${DRIVE()}/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${await driveToken()}` }, cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const buf = res.ok ? await res.arrayBuffer() : null;
      if (buf && sniff(buf)) return { buf, type: sniff(buf) };
    } catch {}
    if (!HOOK()) throw new Error('Couldn’t open that picture in Drive');
  }
  const buf = await (await viaMake({ action: 'get', file_id: id })).arrayBuffer();
  if (!sniff(buf)) throw new Error('Drive didn’t send back a picture');
  return { buf, type: sniff(buf) };
}

// A Drive picture at thumbnail size → { buf, type }. Fetched by the server (not each viewer's browser),
// because Google's lh3 links only load reliably for people signed into Google with access to the file.
export async function readThumb(id, w = 500) {
  try {
    const res = await fetch(`${lh3(id)}=w${w}`, { next: { revalidate: 604800 }, signal: AbortSignal.timeout(8000) });
    const buf = res.ok ? await res.arrayBuffer() : null;
    if (buf && sniff(buf)) return { buf, type: sniff(buf) };
  } catch {}
  return readImage(id);
}

// A JPEG (base64) → its new Drive file id
// Saving falls back to the Make scenario too (Dec 16 2026): when Drive refuses the direct save as DRIVE_UPLOAD_USER (403: its
// domain-wide access isn't granted, so not even the app's own folder can be made), the picture goes through Make, as it did before
// direct saving. Once refused, this server goes straight to Make.
let directRefused = false;
const viaMakeSave = async (name, data) => {
  const j = await (await viaMake({ action: 'put', name, data })).json().catch(() => ({}));
  if (!DRIVE_ID.test(j.id || '')) throw new Error('Drive didn’t confirm the upload');
  return j.id;
};
export async function saveImage(name, data) {
  if (!driveDirect() || (directRefused && HOOK())) return viaMakeSave(name, data);
  try { return await saveDirect(name, data); }
  catch (e) {
    // Drive's refusal reads "(403)" or, with Google's reason, "(403: accessNotConfigured – …)": either way, Make saves it instead
    if (!HOOK() || !/\(40[134]\b/.test(e.message)) throw e;
    console.warn('Drive refused the direct save; saving through Make', e.message);
    directRefused = true;
    return viaMakeSave(name, data);
  }
}
async function saveDirect(name, data) {
  const buf = Buffer.from(String(data), 'base64');
  const type = sniff(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)) || 'image/jpeg';
  const boundary = `ep${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const bodyFor = parent => Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parent] })}\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`),
    buf, Buffer.from(`\r\n--${boundary}--`),
  ]);
  const t = await driveToken();
  // The Dashboard images folder, or the app's own folder when Drive refuses it (drive.file access, see lib/ops/driveupload.js)
  const res = await withUploadFolder(t, FOLDER(), parent => fetch(`${DRIVE()}/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id`, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(40000),
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': `multipart/related; boundary=${boundary}` }, body: bodyFor(parent),
  }));
  const j = res.ok ? await res.json().catch(() => ({})) : {};
  if (!DRIVE_ID.test(j.id || '')) throw new Error(`Drive didn’t confirm the upload (${res.status})`);
  // Anyone with the link can view it, so the lh3 address works for the dashboard, Meta and the publisher
  const sh = await fetch(`${DRIVE()}/drive/v3/files/${j.id}/permissions?supportsAllDrives=true`, { method: 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }) });
  if (!sh.ok) console.error('Social picture saved but not shared', j.id, sh.status);
  return j.id;
}

// Part of a Drive video, for the Reel maker's cover stills (Dec 16 2026): the browser plays the clip from our own address and draws
// frames from it, which it couldn't do from Drive's. Asked in pieces of at most 4 MB (a Range request), so no answer is too big for
// a Vercel function; the video player asks for the next piece itself. → the Drive Response (206 with Content-Range, or an error)
export const VIDEO_PIECE = 4 * 1024 * 1024;
export async function readVideoPiece(id, range = '') {
  if (!driveDirect()) throw new Error('Reading videos from Drive isn’t set up (DRIVE_UPLOAD_USER in Vercel)');
  const m = String(range).match(/^bytes=(\d+)-(\d*)$/), start = m ? Number(m[1]) : 0;
  const end = Math.min(m && m[2] ? Number(m[2]) : Infinity, start + VIDEO_PIECE - 1);
  return fetch(`${DRIVE()}/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${await driveToken()}`, Range: `bytes=${start}-${end}` }, cache: 'no-store', signal: AbortSignal.timeout(25000) });
}
