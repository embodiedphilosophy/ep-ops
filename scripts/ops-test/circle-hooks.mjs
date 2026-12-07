// Circle workflow webhooks (lib/ops/circlehooks.js) against a local stand-in for Google Sheets, Kit and Circle.
// Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/circle-hooks.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const calls = [], members = [];
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString(), u = new URL(req.url, 'http://x');
  let body = null; try { body = raw ? JSON.parse(raw) : null; } catch {}
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/token') return json({ access_token: 'tok', expires_in: 3600 });
  if (u.pathname.startsWith('/v4/spreadsheets/')) { members.push(...body.values); calls.push(`sheet ${decodeURIComponent(u.pathname).split('/values/')[1]} ${u.searchParams.get('valueInputOption')}`); return json({}); }
  if (u.pathname === '/circle/community_members/77') return json({ id: 77, email: 'Buyer@Example.com', name: 'Ana Lee' });
  if (u.pathname.startsWith('/circle/community_members/')) return json({ message: 'not found' }, 404);
  if (u.pathname.startsWith('/kit/')) {
    const p = u.pathname.slice(4);
    calls.push(`kit ${req.method} ${p}${body?.email_address ? ' ' + body.email_address : ''}${body?.first_name ? ' ' + body.first_name : ''}`);
    if (req.method === 'GET' && p === '/subscribers') return json({ subscribers: [{ id: 5, email_address: u.searchParams.get('email_address') }] });
    if (req.method === 'DELETE' && p === '/tags/999/subscribers/5') return json({ error: 'not tagged' }, 404);
    return json({ subscriber: { id: 5 } });
  }
  json({ error: 'unexpected ' + u.pathname }, 500);
});
await new Promise(r => server.listen(0, r));
const B = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { GOOGLE_TOKEN_URL: `${B}/token`, SHEETS_BASE: B, GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@example.iam.gserviceaccount.com', GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  KIT_BASE: `${B}/kit`, KIT_API_KEY: 'k', CIRCLE_API_BASE: `${B}/circle`, CIRCLE_API_TOKEN: 'c' });
delete process.env.CIRCLE_HOOKS;
const H = await import('../../lib/ops/circlehooks.js');
const q = s => new URLSearchParams(s);
const MEMBERS = 'vk4auk6oyv4xczc2ucibazpv9kl4377d', CHECKOUT = 'kxwbu53m0qhl5pr7ynl547qur7qfoiob', CANCEL = 'xynef9wbx2puh1usu88i71dif9f44q4h';

// An unknown address does nothing
assert.equal((await H.handle('guess', {}, q(''))).status, 404);

// Dry run: says what it would do, changes nothing
const d = await H.handle(CHECKOUT, { data: { community_member_id: 77 } }, q(''));
assert.equal(d.status, 200); assert.equal(d.result.dry, true);
assert.deepEqual(d.result.steps, ['upsert', 'tag 24312402', 'tag 26923995']);
assert.equal(calls.length, 0, 'dry run changes nothing');
assert.ok(!JSON.stringify(d.result).includes('@'), 'no emails in what it reports (it goes to the logs)');

process.env.CIRCLE_HOOKS = 'live';

// Checkout: found by Circle member id, upserted with first name, both tags
await H.handle(CHECKOUT, { data: { community_member_id: 77 } }, q(''));
assert.deepEqual(calls.splice(0), ['kit POST /subscribers buyer@example.com Ana', 'kit POST /tags/24312402/subscribers buyer@example.com', 'kit POST /tags/26923995/subscribers buyer@example.com']);

// Members row: Make's columns, typed
await H.handle(MEMBERS, { email: 'm@example.com', space: 'Wisdom School', type: 'member_joined', data: { community_member_id: 12 } }, q(''));
assert.deepEqual(calls.splice(0), ["sheet 'Members'!A:G:append USER_ENTERED"]);
assert.deepEqual(members[0].slice(1), ['Circle', 'Wisdom School', 'member_joined', 'm@example.com', '12', 'Circle workflow webhook']);
await H.handle(MEMBERS, { community_member: { email: 'n@example.com' } }, q(''));
assert.deepEqual(members[1].slice(2, 5), ['Community', 'event', 'n@example.com']);
calls.splice(0);

// Cancellation with the workflow's own settings: its tag, Lapsed, member tags off (a missing tag is fine), win-back
await H.handle(CANCEL, { email: 'c@example.com' }, q('tag_id=111&member_tag_id=999'));
assert.deepEqual(calls.splice(0), ['kit POST /tags/111/subscribers c@example.com', 'kit POST /tags/24312404/subscribers c@example.com',
  'kit GET /subscribers', 'kit DELETE /tags/999/subscribers/5', 'kit DELETE /tags/24312403/subscribers/5',
  'kit POST /sequences/2920192/subscribers c@example.com', 'kit POST /tags/24364855/subscribers c@example.com']);
// sequence_id=none: no win-back; another sequence when it names one
await H.handle(CANCEL, { email: 'c@example.com' }, q('sequence_id=none'));
assert.deepEqual(calls.splice(0), ['kit POST /tags/24312404/subscribers c@example.com']);
await H.handle(CANCEL, { email: 'c@example.com' }, q('sequence_id=42'));
assert.ok(calls.splice(0).includes('kit POST /sequences/42/subscribers c@example.com'));

// Nobody to act on: nothing done, no error
const none = await H.handle(CHECKOUT, { data: { community_member_id: 404 } }, q(''));
assert.equal(none.status, 200); assert.equal(calls.length, 0); assert.match(none.result.note, /nothing to do/);

server.close();
console.log('circle hooks: all checks passed');
