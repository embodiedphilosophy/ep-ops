// Videos play on the website (lib/ops/vimeoembed.js) against a local stand-in for Vimeo and Google Sheets. Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/vimeo-embed.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

// The stand-in Vimeo account: one video per kind of trouble
const videos = {
  111111111: { name: 'Fine everywhere', privacy: { view: 'disable', embed: 'public' }, domains: [] },
  222222222: { name: 'Śiva Sūtras Module 1', privacy: { view: 'disable', embed: 'whitelist' }, domains: ['embodiedphilosophy.com', 'ss.embodiedphilosophy.com'] },
  333333333: { name: 'Private', privacy: { view: 'nobody', embed: 'private' }, domains: [] },
  444444444: { name: 'Password', privacy: { view: 'password', embed: 'whitelist' }, domains: ['embodiedphilosophy.com', 'www.embodiedphilosophy.com', 'ss.embodiedphilosophy.com'] },
};
const tabs = {
  'Event Details': [['How to use'], [], [], ['ID', 'Event', 'Vimeo Video ID'], ['E001', 'A', '222222222/abc123'], ['E002', 'B', ''], ['E003', 'C', '333333333']],
  'Course Pages': [['slug', 'promo'], ['x', 'see https://vimeo.com/444444444 and https://player.vimeo.com/video/111111111?h=1']],
  'Site Offer Paths': [['id', 'content'], ['OP001', JSON.stringify({ free: { video: { id: '555555555', crop: {} } } })]],
};
const writes = [];
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString(), u = new URL(req.url, 'http://x');
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/token') return json({ access_token: 'gt', expires_in: 3600 });
  if (u.pathname.startsWith('/sheets/')) {
    const tab = decodeURIComponent(u.pathname.split('/values/')[1]).replace(/^'|'$/g, '');
    return tabs[tab] ? json({ values: tabs[tab] }) : json({ error: { message: 'Unable to parse range' } }, 400);
  }
  if (u.pathname.startsWith('/vimeo/videos/')) {
    assert.equal(req.headers.authorization, 'Bearer vt');
    const [, , , id, , , host] = u.pathname.split('/');
    const v = videos[id];
    if (!v) return json({ error: 'not found' }, 404);
    if (req.method === 'GET' && u.pathname.endsWith('/privacy/domains')) return json({ data: v.domains.map(domain => ({ domain })) });
    if (req.method === 'GET') return json({ name: v.name, privacy: v.privacy });
    writes.push(`${req.method} ${u.pathname.slice(6)}${raw ? ' ' + raw : ''}`);
    if (req.method === 'PATCH') { Object.assign(v.privacy, JSON.parse(raw).privacy); return json({}); }
    if (req.method === 'PUT' && host) { v.domains.push(decodeURIComponent(host)); res.writeHead(204); return res.end(); }
  }
  json({ error: 'unexpected ' + req.method + ' ' + u.pathname }, 500);
});
await new Promise(r => server.listen(0, r));
const B = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  VIMEO_API_BASE: `${B}/vimeo`, VIMEO_TOKEN: 'vt', SHEETS_BASE: `${B}/sheets`, GOOGLE_TOKEN_URL: `${B}/token`, CALENDAR_SHEET_ID: 'cal',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'test@example.com', GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
});
delete process.env.VIMEO_EMBED_FIX; delete process.env.VIMEO_EMBED_HOSTS;
const V = await import('../../lib/ops/vimeoembed.js');
const errs = []; const oe = console.error; console.error = (...a) => errs.push(a.join(' '));

// Ids in every shape people paste
assert.equal(V.vimeoId('995814485'), '995814485');
assert.equal(V.vimeoId('1231410525/33eeae6021'), '1231410525');
assert.equal(V.vimeoId('https://vimeo.com/995814485'), '995814485');
assert.equal(V.vimeoId('https://player.vimeo.com/video/995814485?h=ab12'), '995814485');
assert.equal(V.vimeoId('https://vimeo.com/manage/videos/995814485'), '995814485');
assert.equal(V.vimeoId('hello'), '');

// The plan: public embeds need nothing; a short domain list gets the missing ones; private and password get hidden + listed
assert.equal(V.planFix({ view: 'disable', embed: 'public' }).ok, true);
assert.equal(V.planFix({ view: 'unlisted', embed: 'public' }).ok, true);
const p = V.planFix({ view: 'disable', embed: 'whitelist' }, ['embodiedphilosophy.com']);
assert.deepEqual(p.add, ['www.embodiedphilosophy.com', 'ss.embodiedphilosophy.com']);
assert.deepEqual(p.patch, {});
const q = V.planFix({ view: 'nobody', embed: 'private' }, []);
assert.deepEqual(q.patch, { view: 'disable', embed: 'whitelist' });
assert.equal(q.add.length, 3);
assert.ok(!JSON.stringify(V.planFix({ view: 'password', embed: 'whitelist' })).includes('"anybody"'), 'never made public on vimeo.com');

// Preview hosts: only this team's Vercel previews can be added by hand
assert.equal(V.isPreviewHost('ep-website-kec9nry63-embodied-philosophy.vercel.app'), true);
assert.equal(V.isPreviewHost('evil.example.com'), false);
const pv = await V.checkEmbed('222222222', { hosts: ['ep-website-abc-embodied-philosophy.vercel.app', 'evil.example.com'] });
assert.deepEqual(pv.add, ['www.embodiedphilosophy.com', 'ep-website-abc-embodied-philosophy.vercel.app']);
assert.equal(writes.length, 0, 'a check changes nothing');

// Switched off: reports, writes nothing
process.env.VIMEO_EMBED_FIX = 'off';
const off = await V.ensureEmbeddable('333333333');
assert.equal(off.fixed, false); assert.equal(off.dry, true); assert.equal(writes.length, 0);
assert.match(await V.embedNote('333333333'), /won’t play on the website/);
delete process.env.VIMEO_EMBED_FIX;

// On: the Śiva Sūtras case (domain list missing www) is put right, and a second run does nothing
const fixed = await V.ensureEmbeddable('https://vimeo.com/222222222');
assert.equal(fixed.fixed, true);
assert.deepEqual(writes, ['PUT /videos/222222222/privacy/domains/www.embodiedphilosophy.com']);
assert.equal((await V.ensureEmbeddable('222222222')).fixed, false);
assert.equal(writes.length, 1);

// A video that isn't in the account: a clear error, nothing written
await assert.rejects(V.ensureEmbeddable('999999999'), /no video 999999999/);
await assert.rejects(V.ensureEmbeddable('not a video'), /isn’t a Vimeo/);

// The sweep reads ids from the Event Details column, links in Course Pages and JSON in Site Offer Paths;
// a tab that doesn't exist yet is skipped, a missing video is reported, every other one is fixed
writes.length = 0;
const s = await V.sweepEmbeds();
assert.deepEqual(new Set(V.idsInTable(tabs['Event Details'])), new Set(['222222222', '333333333']));
assert.deepEqual(new Set(V.idsInTable(tabs['Course Pages'])), new Set(['444444444', '111111111']));
assert.deepEqual(V.idsInTable(tabs['Site Offer Paths']), ['555555555']);
assert.equal(s.checked, 4);
assert.deepEqual(s.fixed.map(f => f.id).sort(), ['333333333', '444444444']);
assert.deepEqual(s.failed.map(f => f.id), ['555555555']);
assert.equal(s.skipped.length, 1); assert.match(s.skipped[0], /Site Landing Pages: no such tab yet/);
assert.equal(videos[333333333].privacy.view, 'disable'); assert.equal(videos[333333333].privacy.embed, 'whitelist');
assert.equal(videos[444444444].privacy.view, 'disable');
assert.ok(writes.every(w => !/"anybody"|"public"/.test(w)), 'nothing made public');

console.error = oe;
server.close();
console.log('vimeo-embed: all checks passed');
