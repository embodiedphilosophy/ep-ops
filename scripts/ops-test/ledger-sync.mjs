// Payments → revenue sheet (lib/ops/ledgersync.js) against a local stand-in for Google Sheets (the Transactions tab),
// Stripe (two accounts) and PayPal. Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/ledger-sync.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const now = Math.floor(Date.now() / 1000), today = new Date().toISOString().slice(0, 10);
const bt = (fee, extra = {}) => ({ fee, type: 'charge', reporting_category: 'charge', ...extra });
const ch = (id, o) => ({ id, status: 'succeeded', created: now - 3600, amount: 7900, amount_refunded: 0, customer: 'cus_1', description: '', billing_details: { email: 'A@Example.com' }, balance_transaction: bt(259), ...o });
// The sheet: header + one charge already on it (with no refund yet) + one PayPal transaction already on it
const sheet = [['Date', '', 'Gateway', 'Gross', 'Fee', 'Refunded', 'Net', 'Category', 'Channel', 'Customer', 'Description', '', 'Charge id', 'PayPal id', 'Email', 'Source', 'Campaign'],
  [today, '', 'Stripe', '79', '2.59', '0', '', 'SLO', 'Stripe direct', 'cus_0', 'Old', '', 'ch_old', '', 'old@example.com'],
  [today, '', 'PayPal', '25', '1.10', '0', '', 'SLO', 'PayPal', 'p@example.com', 'x (T0006)', '', '', 'PPOLD', '']];
const EP = {
  charges: [
    ch('ch_old', { amount_refunded: 7900 }),                                                          // on the sheet; refunded since
    ch('ch_ss', { description: 'Sādhana School · Winter season', application: 'ca_37Xuh3dDZqKr2Dam1wbYgrIhkQWtYYyv' }),   // SamCart
    ch('ch_pwyc', { metadata: { product_name_1: 'Śiva Sūtras (On Demand)' }, description: 'Kit order', amount: 1500, balance_transaction: bt(74) }),
    ch('ch_fail', { status: 'failed' }),
    ch('ch_payout', { balance_transaction: bt(0, { type: 'payout' }) }),
  ],
  refunds: [{ id: 're_1', charge: ch('ch_old', { amount_refunded: 7900 }) }],
};
const CIRCLE = {
  charges: [
    ch('ch_combo', { amount: 309700, description: 'Sādhana School + Sahṛdaya Upāya year', balance_transaction: bt(9010), application: 'ca_circle' }),
    ch('ch_mp', { amount: 999, description: 'Meditation Pass monthly', balance_transaction: bt(59) }),
  ],
  refunds: [],
};
const PP = [
  { transaction_info: { transaction_id: 'PPOLD', transaction_event_code: 'T0006', transaction_status: 'S', transaction_amount: { value: '25.00' }, fee_amount: { value: '-1.10' }, transaction_initiation_date: `${today}T10:00:00+0000` } },
  { transaction_info: { transaction_id: 'PPNEW', transaction_event_code: 'T0006', transaction_status: 'S', transaction_amount: { value: '108.00' }, fee_amount: { value: '-4.07' }, transaction_initiation_date: `${today}T11:00:00+0000` }, cart_info: { item_details: [{ item_name: 'Navarātri 2026' }] }, payer_info: { email_address: 'b@example.com' } },
  { transaction_info: { transaction_id: 'PPFEE', transaction_event_code: 'T0113', transaction_status: 'S', transaction_amount: { value: '-3.00' }, transaction_subject: 'Membership: Wisdom School', transaction_initiation_date: `${today}T12:00:00+0000` } },
  { transaction_info: { transaction_id: 'PPPEND', transaction_event_code: 'T0006', transaction_status: 'P', transaction_amount: { value: '50.00' }, transaction_initiation_date: `${today}T12:00:00+0000` } },
];
const writes = [];
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString(), u = new URL(req.url, 'http://x');
  let body = null; try { body = raw ? JSON.parse(raw) : null; } catch {}
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/token') return json({ access_token: 'tok', expires_in: 3600 });
  if (u.pathname.startsWith('/v4/spreadsheets/')) {
    if (req.method === 'GET') return json({ values: sheet });
    writes.push({ path: decodeURIComponent(u.pathname), input: u.searchParams.get('valueInputOption') || body.valueInputOption, body });
    if (u.pathname.endsWith(':append')) for (const r of body.values) sheet.push(r.map(String));
    if (u.pathname.endsWith(':batchUpdate')) for (const d of body.data) { const n = Number(d.range.match(/F(\d+)$/)[1]); sheet[n - 1][5] = String(d.values[0][0]); }
    return json({});
  }
  if (u.pathname.startsWith('/stripe/v1/')) {
    const acct = { 'Bearer sk_ep': EP, 'Bearer sk_circle': CIRCLE }[req.headers.authorization];
    if (!acct) return json({ error: { message: 'bad key' } }, 401);
    assert.ok(Number(u.searchParams.get('created[gte]')) <= now - 3 * 86400 + 5);
    return json({ data: u.pathname.endsWith('/charges') ? acct.charges : acct.refunds, has_more: false });
  }
  if (u.pathname === '/paypal/v1/oauth2/token') { assert.equal(req.headers.authorization, 'Basic ' + Buffer.from('pid:psecret').toString('base64')); return json({ access_token: 'pptok' }); }
  if (u.pathname === '/paypal/v1/reporting/transactions') return json({ transaction_details: PP, total_pages: 1 });
  json({ error: 'unexpected ' + u.pathname }, 500);
});
await new Promise(r => server.listen(0, r));
const B = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { GOOGLE_TOKEN_URL: `${B}/token`, SHEETS_BASE: B, GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@example.iam.gserviceaccount.com', GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  STRIPE_API_BASE: `${B}/stripe`, STRIPE_LEDGER_KEY: 'sk_ep', STRIPE_CIRCLE_LEDGER_KEY: 'sk_circle', PAYPAL_API_BASE: `${B}/paypal`, PAYPAL_CLIENT_ID: 'pid', PAYPAL_CLIENT_SECRET: 'psecret' });
delete process.env.LEDGER_SYNC; delete process.env.OPS_LIVE;
const L = await import('../../lib/ops/ledgersync.js');

// The Make rules, by hand
assert.equal(L.stripeCategory('Śiva Sūtras (On Demand)'), 'SLO');
assert.equal(L.stripeCategory('Meditation Monday drop-in'), 'Meditation Pass');
assert.equal(L.circleCategory('Sahṛdaya Upāya mentorship'), 'SLO');
assert.equal(L.paypalCategory('T0006', 'monthly premium'), 'Wisdom School');
// UScreen's fee handed back on a refund: a negative fee, not a $1.08 sale
const back = L.paypalRow({ transaction_info: { transaction_id: 'PPBACK', transaction_event_code: 'T0113', transaction_status: 'S', transaction_amount: { value: '1.08' }, transaction_subject: 'Membership: Wisdom School', transaction_initiation_date: `${today}T12:00:00+0000` } });
assert.deepEqual([back[3], back[4], back[8]], [0, -1.08, 'UScreen']);

// Dry run: reports, writes nothing
const d = await L.sync();
assert.equal(d.dry, true);
assert.equal(d.added, 7, 'ss, pwyc, combo ×2, mp, PayPal sale and UScreen fee');
assert.equal(writes.length, 0, 'dry run writes nothing');
assert.ok(!JSON.stringify(d).includes('@'), 'no emails in what it reports (it goes to the logs)');

// Live
Object.assign(process.env, { LEDGER_SYNC: 'live', OPS_LIVE: '1' });
const r = await L.sync();
assert.equal(r.dry, false); assert.equal(r.refunds, 1);
assert.equal(writes[0].input, 'USER_ENTERED', 'typed like a person, as Make did');
const byId = id => sheet.filter(x => x[12] === id || x[13] === id);
assert.deepEqual(byId('ch_ss')[0].slice(0, 15), [today, '', 'Stripe', '79', '2.59', '0', '', 'Sādhana School', 'SamCart', 'cus_1', 'Sādhana School · Winter season', '', 'ch_ss', '', 'a@example.com']);
assert.equal(byId('ch_pwyc')[0][7], 'SLO'); assert.equal(byId('ch_pwyc')[0][3], '15');
const combo = byId('ch_combo');
assert.equal(combo.length, 2, 'a combined Circle charge is two rows');
assert.deepEqual(combo.map(x => [x[3], x[4], x[7], x[10]]), [['1797', '52.28', 'Sādhana School', 'Sādhana School + Sahṛdaya Upāya year (combined: SS share)'], ['1300', '37.82', 'SLO', 'Sādhana School + Sahṛdaya Upāya year (combined: SU share)']]);
assert.equal(byId('ch_mp')[0][7], 'Meditation Pass'); assert.equal(byId('ch_mp')[0][8], 'Circle');
assert.equal(byId('PPNEW')[0][7], 'Seasonal Intensive'); assert.equal(byId('PPNEW')[0][4], '4.07'); assert.equal(byId('PPNEW')[0][10], 'Navarātri 2026 (T0006)');
assert.deepEqual([byId('PPFEE')[0][3], byId('PPFEE')[0][4], byId('PPFEE')[0][7], byId('PPFEE')[0][8]], ['0', '3', 'Wisdom School', 'UScreen']);
for (const id of ['ch_fail', 'ch_payout', 'PPPEND']) assert.equal(byId(id).length, 0, `${id} is not a sale`);
assert.equal(byId('ch_old').length, 1, 'already on the sheet: not added again');
assert.equal(byId('ch_old')[0][5], '79', 'its refund is filled in');
assert.equal(byId('PPOLD').length, 1);
// Oldest first
const added = sheet.slice(3).map(x => x[0]); assert.deepEqual(added, [...added].sort());

// Again: nothing new
const n = writes.length;
const again = await L.sync();
assert.equal(again.added, 0); assert.equal(again.refunds, 0); assert.equal(writes.length, n);

// One source down: the others still run, and it says which
process.env.STRIPE_CIRCLE_LEDGER_KEY = 'wrong';
CIRCLE.charges.push(ch('ch_new2', { description: 'Wisdom School' }));
EP.charges.push(ch('ch_new3', { description: 'Tarka subscription' }));
const part = await L.sync();
assert.match(part.sources['Circle Stripe'], /couldn’t read/);
assert.equal(byId('ch_new3').length, 1);

server.close();
console.log('ledger sync: all checks passed');
