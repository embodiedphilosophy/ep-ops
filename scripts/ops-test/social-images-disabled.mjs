// Drive switched off for the Google project (403 accessNotConfigured, Google's reason in the message): a picture is still
// saved, through Make's image webhook. Local stand-ins only; nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/social-images-disabled.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)]);
const log = [];
const off = { error: { code: 403, status: 'PERMISSION_DENIED', message: 'Google Drive API has not been used in project 1 before or it is disabled.', errors: [{ reason: 'accessNotConfigured' }] } };
const server = http.createServer(async (req, res) => {
  for await (const _ of req);
  const u = new URL(req.url, 'http://x'); log.push(`${req.method} ${u.pathname}`);
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/token') return json({ access_token: 'tok', expires_in: 3600 });
  if (u.pathname === '/make') return json({ id: 'make' + 'y'.repeat(24) });
  return json(off, 403); // every Drive call
});
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  GOOGLE_TOKEN_URL: `${base}/token`, DRIVE_API_BASE: base, GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@example.iam.gserviceaccount.com',
  GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), DRIVE_UPLOAD_USER: 'owner@example.com',
  SOCIAL_IMAGES_FOLDER_ID: 'folder123', SOCIAL_IMAGES_HOOK: `${base}/make`,
});
const { saveImage } = await import('../../lib/ops/socialimages.js');
const warn = console.warn; console.warn = () => {};
const id = await saveImage('cover.jpg', JPG.toString('base64'));
assert.equal(id, 'make' + 'y'.repeat(24), 'saved through Make');
const drives = log.filter(l => !/\/(token|make)$/.test(l)).length;
assert.equal(await saveImage('cover2.jpg', JPG.toString('base64')), 'make' + 'y'.repeat(24));
assert.equal(log.filter(l => !/\/(token|make)$/.test(l)).length, drives, 'once refused, later saves go straight to Make');
console.warn = warn; server.close();
console.log('social images with Drive switched off: all checks passed');
