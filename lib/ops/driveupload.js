// Pictures and video go from the browser straight to Google Drive, so Vercel's request-size limit never
// applies. The server only opens the upload ("resumable session") and hands the browser its one-time address.
// The file is saved as a real Workspace user (domain-wide delegation, the way Meet rooms are made), because
// a service account has no Drive space of its own.
// Vercel: DRIVE_UPLOAD_USER (the Workspace user who owns the folder), optional SOCIAL_UPLOADS_FOLDER_ID (the "Social Uploads" folder;
// without it, or when Drive refuses it, uploads go to the app's own folder, see withUploadFolder).
// One-time Google Workspace step: allow the website's service account the scope https://www.googleapis.com/auth/drive.file.
import { delegatedToken } from '../google';

const API = () => process.env.DRIVE_API_BASE || 'https://www.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const driveUploadConfigured = () => !!process.env.DRIVE_UPLOAD_USER;
export const ALLOWED = { image: ['image/jpeg', 'image/png', 'image/webp'], video: ['video/mp4', 'video/quicktime'] };
export const MAX_BYTES = { image: 30e6, video: 1e9 };

// Why uploads can fall back to a folder of our own (Dec 2026): the app only has Drive's narrow "drive.file" access, which
// can't put files into a folder the app didn't make itself. Google then answers 403, so every upload failed. When the
// chosen folder is refused, uploads go to "EP Social – Ops uploads", a folder this app makes once in DRIVE_UPLOAD_USER's
// Drive and shares with the team's domain (it can always write there). No Google Admin change is needed.
export const APP_FOLDER_NAME = 'EP Social – Ops uploads';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
let appFolderId = '';
const refused = new Set(); // folders Drive has refused this server, skipped from then on
// Google's own reason for a refusal (e.g. storageQuotaExceeded, accessNotConfigured), so the message says what to fix
const googleWhy = b => { const e = b?.error, r = e?.errors?.[0]?.reason || e?.status, m = String(e?.message || '').slice(0, 160); return r || m ? `: ${[r, m].filter(Boolean).join(' – ')}` : ''; };
const auth = t => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json; charset=UTF-8' });

// → the id of the app's own uploads folder, found (drive.file only sees folders this app made) or made
export async function appFolder(t) {
  if (appFolderId) return appFolderId;
  const q = `name='${APP_FOLDER_NAME}' and mimeType='${FOLDER_MIME}' and trashed=false`;
  const l = await fetch(`${API()}/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`, { cache: 'no-store', headers: auth(t) });
  const found = l.ok ? (await l.json().catch(() => ({}))).files?.[0]?.id : '';
  if (found) return (appFolderId = found);
  const c = await fetch(`${API()}/drive/v3/files?fields=id`, { method: 'POST', cache: 'no-store', headers: auth(t), body: JSON.stringify({ name: APP_FOLDER_NAME, mimeType: FOLDER_MIME }) });
  const body = await c.json().catch(() => ({}));
  const id = c.ok ? body.id : '';
  if (!id) throw new Error(`Drive wouldn’t make the uploads folder (${c.status}${googleWhy(body)})`);
  // Staff can find the uploads in Drive; failing to share the folder doesn't stop the upload
  const domain = String(process.env.DRIVE_UPLOAD_USER || '').split('@')[1]?.trim();
  if (domain) await fetch(`${API()}/drive/v3/files/${id}/permissions`, { method: 'POST', cache: 'no-store', headers: auth(t), body: JSON.stringify({ role: 'reader', type: 'domain', domain }) }).catch(() => {});
  return (appFolderId = id);
}

// Runs send(parentId) with the chosen folder; if Drive refuses that folder (403/404), once more with the app's own folder.
// send must return the fetch Response.
export async function withUploadFolder(t, folderId, send) {
  if (folderId && !refused.has(folderId)) {
    const res = await send(folderId);
    if (res.status !== 403 && res.status !== 404) return res;
    console.warn('Drive refused the uploads folder; using the app’s own folder', res.status);
    refused.add(folderId);
  }
  return send(await appFolder(t));
}

// → { url } the address the browser PUTs the file to (it answers with the new file's id)
export async function startUpload({ name, size, type, origin, folderId = process.env.SOCIAL_UPLOADS_FOLDER_ID }) {
  const t = await delegatedToken(SCOPE, process.env.DRIVE_UPLOAD_USER.trim());
  const res = await withUploadFolder(t, folderId, parent => fetch(`${API()}/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id`, {
    method: 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size), ...(origin && { Origin: origin }) },
    body: JSON.stringify({ name, parents: [parent] }),
  }));
  const url = res.headers.get('location');
  if (!res.ok || !url) throw new Error(`Drive wouldn’t start the upload (${res.status}${googleWhy(await res.json().catch(() => ({})))})`);
  return { url };
}

// Anyone with the link can view the file (Meta and the thumbnails fetch it without signing in)
export async function shareFile(id) {
  const t = await delegatedToken(SCOPE, process.env.DRIVE_UPLOAD_USER.trim());
  const res = await fetch(`${API()}/drive/v3/files/${id}/permissions?supportsAllDrives=true`, { method: 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }) });
  if (!res.ok) throw new Error(`Couldn’t share the file (${res.status})`);
}
