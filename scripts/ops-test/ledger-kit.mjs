// Ledger → Kit (lib/ops/ledgerkit.js) against a local stand-in for Google Sheets (the Transactions tab) and Kit v4.
// Nothing real is contacted. node --import ./scripts/ce-test/register.mjs scripts/ops-test/ledger-kit.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const FIRST = 757;
const row = (o = {}) => { const r = Array(17).fill(''); for (const [k, v] of Object.entries(o)) r[k] = v; return r; };
// A date, G amount, H product, J customer, O email, P source, Q campaign
const sheet = [
  row({ 0: '12/1/2026', 6: '$79.00', 7: 'Śiva Sūtras', 14: 'Ann@Example.com' }),                // in Kit, with a source and LTV
  row({ 0: '12/2/2026', 6: '$25.00', 7: 'Inner Saboteur', 14: 'nobody@example.com' }),          // not in Kit
  row({ 0: '12/3/2026', 6: '$40.00', 7: 'X', 14: 'done@example.com', 15: 'Meta', 16: 'c1' }),  // already enriched
  row({ 0: '12/4/2026', 6: '$10.00', 7: 'Y' }),                                                  // no email
  row({ 0: '12/5/2026', 6: '($20.00)', 7: 'Refund', 9: 'bob@example.com' }),                     // email in J, refund, in Kit with nothing set
];
const subs = {
  'ann@example.com': { id: 11, email_address: 'ann@example.com', fields: { utm_source: 'meta', utm_campaign: 'pwyc-shiva', first_product: 'Earlier course', lifetime_value: '100.50' } },
  'bob@example.com': { id: 22, email_address: 'bob@example.com', fields: {} },
};
const kitWrites = [];
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString(), u = new URL(req.url, "http://x"); let body = null; try { body = raw ? JSON.parse(raw) : null; } catch {}
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/token') return json({ access_token: 'tok', expires_in: 3600 });
  if (u.pathname.startsWith('/v4/spreadsheets/') && u.pathname.includes('/values/') && req.method === 'GET') {
    assert.match(decodeURIComponent(u.pathname), /'Transactions'!A757:Q$/);
    return json({ values: sheet.map(r => { const c = [...r]; while (c.length && c[c.length - 1] === '') c.pop(); return c; }) });
  }
  if (u.pathname.endsWith('/values:batchUpdate')) {
    assert.equal(body.valueInputOption, 'USER_ENTERED');
    for (const d of body.data) { const [, col, n] = d.range.match(/!([A-Z])(\d+)$/); sheet[Number(n) - FIRST][col.charCodeAt(0) - 65] = d.values[0][0]; }
    return json({});
  }
  if (u.pathname === '/kit/v4/subscribers' && req.method === 'GET') { const s = subs[u.searchParams.get('email_address')]; return json({ subscribers: s ? [s] : [] }); }
  if (u.pathname.startsWith('/kit/v4/')) { kitWrites.push({ method: req.method, path: u.pathname, body }); return json({ subscriber: {} }); }
  json({ error: 'unexpected ' + u.pathname }, 500);
});
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  GOOGLE_TOKEN_URL: `${base}/token`, SHEETS_BASE: base, KIT_BASE: `${base}/kit/v4`, KIT_API_KEY: 'test',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@example.iam.gserviceaccount.com', GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
});
delete process.env.LEDGER_KIT; delete process.env.OPS_LIVE;
const L = await import('../../lib/ops/ledgerkit.js');

assert.equal(L.money('$1,234.50'), 1234.5);
assert.equal(L.money('($20.00)'), -20);
assert.equal(L.isLive(), false, 'dry until LEDGER_KIT=live and OPS_LIVE=1');

// Dry run: plans 3 rows, writes nothing
const before = JSON.stringify(sheet);
const d = await L.run();
assert.equal(d.dry, true);
assert.equal(d.waiting, 3);
assert.equal(JSON.stringify(sheet), before, 'dry run wrote nothing to the sheet');
assert.equal(kitWrites.length, 0, 'dry run wrote nothing to Kit');
assert.ok(!JSON.stringify(d).includes('@'), 'no email addresses in what the run reports (it goes to the logs)');

// Live
process.env.LEDGER_KIT = 'live'; process.env.OPS_LIVE = '1';
const r = await L.run({ limit: 10 });
assert.equal(r.dry, false);
assert.equal(r.done, 3); assert.equal(r.failed, 0); assert.equal(r.left, 0);
assert.deepEqual(sheet[0].slice(15, 17), ['meta', 'pwyc-shiva']);
assert.deepEqual(sheet[1].slice(15, 17), ['Not in Kit', '']);
assert.deepEqual(sheet[2].slice(15, 17), ['Meta', 'c1'], 'already-enriched row untouched');
assert.equal(sheet[3][15], '', 'row without an email untouched');
assert.deepEqual(sheet[4].slice(15, 17), ['Kit (no source)', '']);
const tags = kitWrites.filter(w => w.path === '/kit/v4/tags/24312402/subscribers').map(w => w.body.email_address);
assert.deepEqual(tags.sort(), ['ann@example.com', 'bob@example.com'], 'Stage: Customer for buyers in Kit only');
const ann = kitWrites.find(w => w.path === '/kit/v4/subscribers/11').body.fields;
assert.deepEqual(ann, { last_purchase_date: '12/1/2026', first_product: 'Earlier course', first_source: 'meta', lifetime_value: '179.5' });
const bob = kitWrites.find(w => w.path === '/kit/v4/subscribers/22').body.fields;
assert.deepEqual(bob, { last_purchase_date: '12/5/2026', first_product: 'Refund', lifetime_value: '-20' }, 'no blank first_source sent');

// Run again: nothing left, so lifetime_value is never added twice
const n = kitWrites.length;
const again = await L.run();
assert.equal(again.waiting, 0);
assert.equal(kitWrites.length, n);

server.close();
console.log('ledger → kit: all checks passed');
