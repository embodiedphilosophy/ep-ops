// Social pictures saved to and read from Drive directly (lib/ops/socialimages.js), against a local stand-in for
// Google's token, Drive and Make's image webhook. Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/social-images-drive.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082', 'hex');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)]);
const files = new Map(), log = [], folders = new Map(), sessions = [];
let base = '';
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks), u = new URL(req.url, 'http://x');
  log.push(`${req.method} ${u.pathname}`);
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/token') return json({ access_token: 'tok', expires_in: 3600 });
  if (req.headers.authorization && req.headers.authorization !== 'Bearer tok') return json({ error: 'bad token' }, 401);
  // drive.file access: a folder this app didn't make is refused (403), like Google does
  const REFUSED = 'refusedFolder0123456789';
  if (u.pathname === '/upload/drive/v3/files' && req.method === 'POST' && u.searchParams.get('uploadType') === 'resumable') {
    const meta = JSON.parse(body);
    if (meta.parents?.[0] === REFUSED) return json({ error: { code: 403, reason: 'appNotAuthorizedToFile' } }, 403);
    sessions.push(meta);
    res.writeHead(200, { Location: `${base}/session/${sessions.length}` }); return res.end('{}');
  }
  if (u.pathname === '/drive/v3/files' && req.method === 'GET') {
    const q = u.searchParams.get('q') || '';
    return json({ files: [...folders.entries()].filter(([, n]) => q.includes(`name='${n}'`)).map(([id]) => ({ id })) });
  }
  if (u.pathname === '/drive/v3/files' && req.method === 'POST') {
    const meta = JSON.parse(body); const id = 'appfolder' + crypto.randomBytes(8).toString('hex');
    folders.set(id, meta.name); return json({ id });
  }
  if (u.pathname === '/upload/drive/v3/files' && req.method === 'POST') {
    const boundary = /boundary=(.+)$/.exec(req.headers['content-type'])[1];
    const text = body.toString('latin1'), parts = text.split(`--${boundary}`);
    const meta = JSON.parse(parts[1].split('\r\n\r\n')[1]);
    const raw = parts[2].slice(parts[2].indexOf('\r\n\r\n') + 4).replace(/\r\n$/, '');
    if (meta.parents?.[0] === REFUSED) return json({ error: { code: 403 } }, 403);
    const id = 'f' + crypto.randomBytes(14).toString('hex');
    files.set(id, { meta, bytes: Buffer.from(raw, 'latin1'), type: /Content-Type: (\S+)/.exec(parts[2])[1], shared: false });
    return json({ id });
  }
  let m;
  if ((m = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)\/permissions$/))) { const f = files.get(m[1]); if (f) f.shared = JSON.parse(body); else if (folders.has(m[1])) folders.shared = JSON.parse(body); return json({ id: 'p1' }); }
  if ((m = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/)) && u.searchParams.get('alt') === 'media') {
    const f = files.get(decodeURIComponent(m[1])); if (!f) return json({ error: 'not found' }, 404);
    res.writeHead(200, { 'Content-Type': f.type }); return res.end(f.bytes);
  }
  if (u.pathname === '/make') {
    const p = JSON.parse(body);
    if (p.action === 'get') { res.writeHead(200); return res.end(PNG); }
    if (p.action === 'put') return json({ id: 'make' + 'x'.repeat(24) });
  }
  json({ error: 'unexpected ' + u.pathname }, 500);
});
await new Promise(r => server.listen(0, r));
base = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  GOOGLE_TOKEN_URL: `${base}/token`, DRIVE_API_BASE: base, GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@example.iam.gserviceaccount.com',
  GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), DRIVE_UPLOAD_USER: 'owner@example.com',
  SOCIAL_IMAGES_FOLDER_ID: 'folder123', SOCIAL_IMAGES_HOOK: `${base}/make`,
});
const { saveImage, readImage } = await import('../../lib/ops/socialimages.js');

// Save: straight to Drive, into the folder, the exact bytes, shared with anyone who has the link; Make not called
const id = await saveImage('crop-test.jpg', JPG.toString('base64'));
const f = files.get(id);
assert.ok(f, 'saved to Drive');
assert.deepEqual(f.meta, { name: 'crop-test.jpg', parents: ['folder123'] });
assert.equal(f.type, 'image/jpeg');
assert.ok(f.bytes.equals(JPG), 'same bytes');
assert.deepEqual(f.shared, { role: 'reader', type: 'anyone' });
assert.ok(!log.includes('POST /make'), 'Make not used to save');

// Read: our own file comes from Drive (the lh3 link can't be reached here), not Make
const r = await readImage(id);
assert.equal(r.type, 'image/jpeg');
assert.ok(!log.includes('POST /make'), 'Make not used to read our file');

// Read an older picture Drive won't show this app → Make fallback still works
const old = await readImage('older' + 'y'.repeat(20));
assert.equal(old.type, 'image/png');
assert.ok(log.includes('POST /make'), 'Make used only for the older picture');

// The chosen folder refused (drive.file can't write into a folder the app didn't make): the picture goes to the app's
// own folder, made once and shared with the team's domain; a second save reuses it and doesn't ask the refused folder again
process.env.SOCIAL_IMAGES_FOLDER_ID = 'refusedFolder0123456789';
const rid = await saveImage('refused.jpg', JPG.toString('base64'));
const appId = [...folders.keys()][0];
assert.equal(folders.size, 1, 'one folder made');
assert.equal(folders.get(appId), 'EP Social – Ops uploads');
assert.deepEqual(folders.shared, { role: 'reader', type: 'domain', domain: 'example.com' });
assert.deepEqual(files.get(rid).meta.parents, [appId]);
const before = log.filter(l => l === 'POST /upload/drive/v3/files').length;
const rid2 = await saveImage('refused2.jpg', JPG.toString('base64'));
assert.deepEqual(files.get(rid2).meta.parents, [appId]);
assert.equal(log.filter(l => l === 'POST /upload/drive/v3/files').length, before + 1, 'refused folder not asked again');
assert.equal(folders.size, 1, 'folder reused');

// Video / big uploads (resumable): same fallback, same folder
const { startUpload, driveUploadConfigured } = await import('../../lib/ops/driveupload.js');
assert.ok(driveUploadConfigured(), 'uploads work with only DRIVE_UPLOAD_USER');
const up = await startUpload({ name: 'clip.mp4', size: 1000, type: 'video/mp4', folderId: 'refusedFolder0123456789' });
assert.match(up.url, /\/session\/1$/);
assert.deepEqual(sessions[0].parents, [appId]);
const up2 = await startUpload({ name: 'clip2.mp4', size: 1000, type: 'video/mp4', folderId: 'goodFolder0123456789' });
assert.match(up2.url, /\/session\/2$/);
assert.deepEqual(sessions[1].parents, ['goodFolder0123456789'], 'a folder Drive accepts is still used');

// Without DRIVE_UPLOAD_USER: saves go through Make, as before
delete process.env.DRIVE_UPLOAD_USER;
const mid = await saveImage('x.jpg', JPG.toString('base64'));
assert.equal(mid, 'make' + 'x'.repeat(24));

server.close();
console.log('social images via Drive: all checks passed');
