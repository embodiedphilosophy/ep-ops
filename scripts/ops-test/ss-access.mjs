// Sādhana School access off Make (lib/ops/ssaccess.js and the circle-hook route's paywall job) against a local
// stand-in for Circle, Kit and Google Sheets. Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/ss-access.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const calls = [];
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString(), u = new URL(req.url, 'http://x'), p = u.pathname;
  let body = null; try { body = raw ? JSON.parse(raw) : null; } catch {}
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (p === '/token') return json({ access_token: 'tok', expires_in: 3600 });
  if (p.startsWith('/v4/spreadsheets/')) { calls.push(`sheet ${decodeURIComponent(p.split('/values/')[1])} ${body.values[0].slice(1, 5).join('|')}`); return json({}); }
  if (p.startsWith('/circle/')) {
    const c = p.slice(7);
    if (c === '/community_members/77') return json({ email: 'Buyer@Example.com', name: 'Ana' });
    if (c === '/community_members') { calls.push(`circle member ${body.email} [${body.space_ids}] invite=${!body.skip_invitation}`); return body.email === 'old@example.com' ? json({ message: 'already a member' }, 422) : json({ id: 1 }); }
    if (c === '/space_members') { calls.push(`circle ${req.method === 'DELETE' ? '-' : '+'}space ${body?.space_id ?? u.searchParams.get('space_id')}`); return json({}); }
    const g = c.match(/^\/access_groups\/(\d+)\/community_members$/);
    if (g) { calls.push(`circle ${req.method === 'DELETE' ? '-' : '+'}group ${g[1]}`); return json({}); }
  }
  if (p.startsWith('/kit/')) {
    const k = p.slice(4);
    calls.push(`kit ${req.method} ${k}`);
    if (req.method === 'GET' && k === '/subscribers') return json({ subscribers: [{ id: 5 }] });
    return json({ subscriber: { id: 5 } });
  }
  json({ error: 'unexpected ' + p }, 500);
});
await new Promise(r => server.listen(0, r));
const B = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { GOOGLE_TOKEN_URL: `${B}/token`, SHEETS_BASE: B, GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@example.iam.gserviceaccount.com', GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  CIRCLE_API_BASE: `${B}/circle`, CIRCLE_API_TOKEN: 'c', KIT_BASE: `${B}/kit`, KIT_API_KEY: 'k' });
delete process.env.SS_ACCESS;
const S = await import('../../lib/ops/ssaccess.js');
const { handle } = await import('../../lib/ops/circlehooks.js');
const q = s => new URLSearchParams(s);
const take = () => calls.splice(0);

// SamCart → what the engine is asked to do (Make's tables)
const order = (type, pid, email = 'Stu@Example.com') => ({ type, product: { id: pid }, customer: { email, first_name: 'Stu', last_name: 'Dent' } });
const y = S.samcartRequest(order('Order', 1117439));
assert.deepEqual([y.action, y.tier, y.spaces, y.tags_add, y.sequence_id], ['grant', 'year', '2896658,2896659,2896660,2896661,2897912,2896662,2896663,2896664,2896665,2896666,2896667,2896668,2896669', '24360185,24360186', '2925287']);
const f = S.samcartRequest(order('refund', 1117471));
assert.deepEqual([f.action, f.spaces, f.tags_add, f.tags_remove, f.sequence_id], ['revoke', '2896662,2896663', '24364853', '24360187', '2920192']);
const su = S.samcartRequest(order('upsellpurchased', 1132505));
assert.deepEqual([su.spaces, su.tags_add, su.sequence_id], ['2896670,2896671,2900305,2897912', '24360191', '']);
assert.equal(S.samcartRequest(order('subscription_delinquent', 1117439)).sequence_id, '');
assert.deepEqual([S.samcartRequest(order('subscription_recovered', 1117439)).tags_remove], ['24364852,24312404']);
assert.equal(S.samcartRequest(order('charge_failed', 1117439)).action, 'payment_failed');
assert.equal(S.samcartRequest(order('Order', 999)), null, 'not a Sādhana School product');
assert.equal(S.samcartRequest({ type: 'order', product: { id: 1117439 } }), null, 'no email');

// Dry run: nothing changes
const d = await S.samcart(order('Order', 1117471));
assert.equal(d.dry, true); assert.equal(take().length, 0);
assert.ok(!JSON.stringify(d).includes('@'));

process.env.SS_ACCESS = 'live';
// Grant a season: silent Circle account with its spaces, each space, two tags, the welcome sequence, the log line
await S.samcart(order('Order', 1117471));
assert.deepEqual(take(), ['circle member stu@example.com [2896658,2896659,2896660,2896661,2897912,2896662,2896663] invite=false',
  ...['2896658', '2896659', '2896660', '2896661', '2897912', '2896662', '2896663'].map(s => `circle +space ${s}`),
  'kit POST /tags/24360185/subscribers', 'kit POST /tags/24360187/subscribers', 'kit POST /sequences/2925287/subscribers',
  "sheet 'Members'!A:G:append SS access engine|New order: order product 1117471|grant|stu@example.com"]);
// Refund: out of the season's spaces, "left" tag on, member tag off, win-back
await S.samcart(order('refund', 1117471));
assert.deepEqual(take().slice(0, 6), ['circle -space 2896662', 'circle -space 2896663', 'kit POST /tags/24364853/subscribers', 'kit GET /subscribers', 'kit DELETE /tags/24360187/subscribers/5', 'kit POST /sequences/2920192/subscribers']);
// Staff are never removed from spaces
const st = await S.samcart(order('refund', 1117439, 'jacob@embodiedphilosophy.com'));
assert.equal(st.staff, true); assert.ok(!take().some(c => c.includes('-space')));
// Payment failed: only the log line
await S.samcart(order('payment_failed', 1117439));
assert.deepEqual(take().map(c => c.split(' ')[0]), ['sheet']);

// Kit tag → Circle access groups
await S.tagGroups({ subscriber: { email_address: 'S@example.com' } }, q('tag=24360188&action=add'));
assert.deepEqual(take(), ['circle +group 162489', 'circle +group 162491']);
await S.tagGroups({ subscriber: { email_address: 's@example.com' } }, q('tag=24360186&action=remove'));
assert.equal(take().length, 6);
assert.equal((await S.tagGroups({ subscriber: { email_address: 'hello@embodiedphilosophy.com' } }, q('tag=24360186&action=remove'))).skipped, 'staff are never removed');
assert.ok((await S.tagGroups({ subscriber: { email_address: 's@example.com' } }, q('tag=1&action=add'))).skipped);

// Navarātri: Circle invitation (with email) to both spaces, then the welcome sequence; already a member → the spaces
await S.navaratri({ subscriber: { email_address: 'N@example.com', first_name: 'Nav' } });
assert.deepEqual(take(), ['circle member n@example.com [2896981,2896982] invite=true', 'kit POST /sequences/2925022/subscribers']);
await S.navaratri({ subscriber: { email_address: 'old@example.com' } });
assert.deepEqual(take(), ['circle member old@example.com [2896981,2896982] invite=true', 'circle +space 2896981', 'circle +space 2896982', 'kit POST /sequences/2925022/subscribers']);

// Circle paywall workflow → Kit tag, through the circle-hook route's job (price filter honoured)
const hook = 'cecsoehaum8yebct6i6f6ey46nk8r3o7';
const ok = await handle(hook, { data: { community_member_id: 77, paywall_price_id: 'p1' } }, q('tag_id=24360187&price_id=p1'));
assert.equal(ok.status, 200); assert.deepEqual(take(), ['kit POST /tags/24360187/subscribers']);
const other = await handle(hook, { data: { community_member_id: 77, paywall_price_id: 'p2' } }, q('tag_id=24360187&price_id=p1'));
assert.equal(other.result.note, 'another price'); assert.equal(take().length, 0);

server.close();
console.log('ss access: all checks passed');
