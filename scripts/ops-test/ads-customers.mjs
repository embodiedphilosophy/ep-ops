// Ads › Customer value (lib/ops/adscustomers.js), in node on PGlite and the Kit and Circle mocks (:4555, `/__ledger`). `source scripts/ops-test/env.sh`, run.sh running. Nothing real is contacted.
// Covers: the identity key (stable, normalised, never the secret); NO address or name anywhere (every stored row, every answer, the log); idempotent re-runs; resumable runs with a tiny budget (same result
// as one go); a refund kept but not counted (and a refunded first purchase passes "first" to the next one); another currency kept apart; the same sale in both sources counted once (and two equal sales in ONE source
// both counted); the 30/90/180/365-day maths and who is eligible, against a hand-computed set and an independent oracle; groups under 5 suppressed with no numbers; spend beside a campaign under the unique-tag rule;
// the missing secret and the changed secret fail closed; sources off, slow or refusing; a preview that asks and keeps nothing.
import crypto from 'node:crypto';
process.removeAllListeners('warning');

const MOCK = 'http://localhost:4555';
if (process.env.ADS_TEST_DB !== 'pglite' || process.env.KIT_BASE !== `${MOCK}/kit/v4`) { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
const out = [];
for (const m of ['log', 'warn', 'error', 'info']) { const o = console[m].bind(console); console[m] = (...a) => { out.push(a.map(String).join(' ')); if (m === 'log' && /^(ok|FAIL|--)/.test(String(a[0]))) o(...a); }; }
const say = (...a) => process.stdout.write(a.join(' ') + '\n');
let bad = 0, good = 0;
const ck = (n, c, extra = '') => { if (c) { good++; say('ok  ', n); } else { bad++; say('FAIL', n, extra); } };
for (const k of ['DATABASE_URL', 'POSTGRES_URL', 'CUSTOMER_KEY_SECRET']) delete process.env[k];
const OPS = process.env.OPS_SECRET;
const S = await import('../../lib/ops/adsstore.js'), C = await import('../../lib/ops/adscustomers.js'), { adsQuery: sql } = await import('../../lib/ops/adsdb.js'), K = await import('../../lib/kit.js'), CP = await import('../../lib/ops/circlepurchases.js');
const SY = await import('../../lib/ops/adssync.js');
const world = body => fetch(`${MOCK}/__ledger`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const stats = () => fetch(`${MOCK}/__ledger?stats=1`).then(r => r.json());
const later = h => new Date(Date.now() + h * 3600e3);   // "a day later": the daily pass starts again once the last one is more than 20 hours old
const wipe = async () => { for (const t of ['ads_purchases', 'ads_customers']) await sql(`DELETE FROM ${t}`); await sql("DELETE FROM ads_settings WHERE key = 'customers_state'"); };
const stateOf = async () => (await S.peekRows('settings', { key: 'customers_state' }, { limit: 1 }))[0]?.value;
const MARKER = /marker|example\.invalid|ledger\.|@/i;

import { KIT, CIRCLE } from './ads-customers-world.mjs';
// An independent oracle: the same rules written the plain way, from the specs alone.
function oracle(kit, circle) {
  const all = [...kit.map(x => ({ ...x, source: 'kit' })), ...circle.map(x => ({ ...x, source: 'circle' }))].filter(x => !x.noEmail && x.status !== 'failed');
  const counted = all.filter(x => x.status !== 'refunded' && (x.currency || 'USD') === 'USD' && x.cents > 0), groups = new Map();
  for (const x of counted) { const k = `${x.who}|${x.ago}|${x.cents}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const final = [];
  for (const g of groups.values()) {
    const by = {}; for (const x of g) (by[x.source] ||= []).push(x);
    const srcs = Object.keys(by).sort((a, b) => by[b].length - by[a].length || (a === 'kit' ? -1 : 1));
    final.push(...(srcs.length === 1 ? g : by[srcs[0]]));
  }
  const people = new Map(); for (const x of final) { if (!people.has(x.who)) people.set(x.who, []); people.get(x.who).push(x); }
  return [...people.entries()].map(([who, ps]) => {
    ps.sort((a, b) => b.ago - a.ago); const f = ps[0], v = n => ps.filter(p => f.ago - p.ago <= n).reduce((t, p) => t + p.cents, 0);
    return { who, first_ago: f.ago, tag: f.utm || '', src: f.src || '', med: f.med || '', product: f.product || 'Meditation Pass', first_cents: f.cents, n: ps.length, total: v(1e9), v30: v(30), v90: v(90), v180: v(180), v365: v(365), rows: ps.length };
  });
}
const groupOracle = (people, dim, label) => {
  const m = new Map();
  for (const p of people) { const l = dim === 'campaign' ? p.tag || 'No campaign tag' : dim === 'medium' ? (p.src || p.med ? `${p.src || '(none)'} / ${p.med || '(none)'}` : 'No source or medium tag') : p.product; if (!m.has(l)) m.set(l, []); m.get(l).push(p); }
  const ps = m.get(label) || [], elig = n => ps.filter(p => p.first_ago >= n), avg = (arr, f) => Math.round(arr.reduce((t, p) => t + p[f], 0) / arr.length);
  return { n: ps.length, first_avg: ps.length ? avg(ps, 'first_cents') : 0, total: ps.reduce((t, p) => t + p.total, 0), win: n => ({ e: elig(n).length, avg: elig(n).length ? avg(elig(n), 'v' + n) : 0 }), rep: { e: elig(90).length, r: elig(90).filter(p => p.n >= 2).length } };
};

await S.ensureAdsTables();
const E = oracle(KIT, CIRCLE);

say('-- (a) the identity key');
{
  const ids = C.makeIds();
  ck('with the secret set, an identity key can be made', !!ids);
  const k = ids.person('Jane.Doe@Example.invalid');
  ck('the same address gives the same key every time, however it is written (case and spaces)', ids.person('  jane.doe@example.invalid ') === k && ids.person('jane.doe@example.invalid') === k);
  ck('a different address gives a different key', ids.person('john.doe@example.invalid') !== k);
  ck('the key is a 64-character hex mark (HMAC-SHA256) that contains neither the address nor the secret', /^[0-9a-f]{64}$/.test(k) && !k.includes('jane') && !k.includes(OPS));
  const expect = crypto.createHmac('sha256', crypto.createHmac('sha256', OPS).update('ep-customer-identity-v1').digest()).update('person|jane.doe@example.invalid').digest('hex');
  ck('it is exactly HMAC-SHA256 of the lower-cased, trimmed address, under a key derived from OPS_SECRET for this one purpose', k === expect);
  ck('the transaction id is scrambled too, differently for each source, and never the same as an identity key', ids.txn('kit', '77') !== ids.txn('circle', '77') && ids.txn('kit', '77') !== ids.person('77') && /^[0-9a-f]{64}$/.test(ids.txn('kit', '77')));
  ck('the fingerprint is short and says nothing of the secret', ids.fingerprint.length === 12 && !OPS.includes(ids.fingerprint));
  const own = C.makeIds({ CUSTOMER_KEY_SECRET: 'a-separate-secret-for-this', OPS_SECRET: OPS });
  ck('CUSTOMER_KEY_SECRET, when set, makes a different key, so rotating OPS_SECRET need not break the ledger', own.person('jane.doe@example.invalid') !== k && own.fingerprint !== ids.fingerprint);
  ck('without any secret there is no key (it fails closed)', C.makeIds({}) === null);
  ck('a reason for a failure never carries an address, a link or a long code', !/@|https?:|abcdefghijklmnopqrstuvwxyz0123/.test(C.scrub(new Error('Kit failed for jane@example.invalid at https://api.kit.com/v4/x with key abcdefghijklmnopqrstuvwxyz0123'))));
  const k1 = C.fromKit({ id: 5, status: 'paid', transaction_time: '2026-11-01T17:00:00Z', total: 12.5, currency: 'usd', email_address: 'A@B.invalid', utm_campaign: 'Not A Tag!', utm_source: 'jane@x.invalid', products: [{ name: 'Name with a@b.invalid' }] }, new Map(), ids).row;
  ck('a purchase becomes the ledger shape: cents, USD, only tag-shaped tags kept (anything else is "no tag"), a product name with an address in it is dropped', k1.cents === 1250 && k1.currency === 'USD' && k1.utm_campaign === '' && k1.utm_source === '' && k1.product === 'Other' && !JSON.stringify(k1).includes('b.invalid'));
  ck('a purchase with no address, or no date, or that failed, makes no row', C.fromKit({ id: 1, transaction_time: '2026-11-01T17:00:00Z', total: 1 }, new Map(), ids).skip === 'no_email' && C.fromKit({ id: 1, email_address: 'a@b.invalid', total: 1 }, new Map(), ids).skip === 'no_time' && C.fromKit({ status: 'failed' }, new Map(), ids).skip === 'failed');
}

say('-- (b) one pass over the designed world (Kit and Circle in pages of 7)');
await world({ kit: KIT, circle: CIRCLE, pageSize: 7 });
{
  const r = await C.runCustomers();
  const st = await stateOf();
  ck('one run reads both sources to the end (several pages each)', r.ok && r.kit.done && r.circle.done && r.kit.pages >= 5 && r.circle.pages >= 2, JSON.stringify({ k: r.kit, c: r.circle }));
  ck('the notes say both first passes are done, and keep no cursor', !!st.kit.first_pass_done_at && !!st.circle.first_pass_done_at && st.kit.cursor === '' && !st.kit.reading && !st.circle.reading);
  const rows = await sql('SELECT * FROM ads_purchases'), custs = await sql('SELECT * FROM ads_customers');
  const stored = KIT.concat(CIRCLE).filter(x => !x.noEmail && x.status !== 'failed').length;
  ck(`every purchase with an address and a date is in the ledger (${stored}), including the refunded, the euro, the free and the duplicate ones`, rows.length === stored, `${rows.length} vs ${stored}`);
  ck(`customers: ${E.length} (people with at least one counted purchase)`, custs.length === E.length, `${custs.length}`);
  const keyOf = who => ids0.person(`ledger.marker.${who}@example.invalid`), ids0 = C.makeIds();
  ck('r1 (only a refunded purchase), e1 (only euros) and f1 (only a free one) are not customers, though their purchases are in the ledger', (await sql('SELECT COUNT(*)::int AS n FROM ads_customers WHERE identity_key = ANY($1::text[])', [['r1', 'e1', 'f1'].map(keyOf)]))[0].n === 0 && (await sql('SELECT COUNT(*)::int AS n FROM ads_purchases WHERE identity_key = ANY($1::text[])', [['r1', 'e1', 'f1'].map(keyOf)]))[0].n === 3);
  const refunded = rows.filter(x => x.refunded), euros = rows.filter(x => x.currency !== 'USD'), dups = rows.filter(x => x.dup);
  ck('refunded purchases are kept and flagged (3), euro purchases kept apart (2), exactly one of the two copies of the shared sale is flagged a duplicate', refunded.length === 3 && euros.length === 2 && dups.length === 1 && dups[0].source === 'circle', `${refunded.length} ${euros.length} ${dups.length}`);
  const skipped = st.kit.skipped, cs = st.circle.skipped;
  ck('purchases with no address (2), and the one that failed, are counted as skipped, not stored', skipped.no_email === 1 && cs.no_email === 1 && skipped.failed === 1);
  ck('two equal sales inside ONE source both count (d2 has two purchases and $20)', (await sql("SELECT purchases, total_cents FROM ads_customers WHERE first_utm_campaign = 'epsilon-2026'"))[0].purchases === 2);
  ck('the shared sale counts once (d1: one purchase, $45)', (await sql("SELECT c.purchases, c.total_cents FROM ads_customers c JOIN ads_purchases p ON p.identity_key = c.identity_key WHERE p.product = 'Refund Test Product' AND p.cents = 4500 LIMIT 1"))[0].purchases === 1);
  const ids = C.makeIds();
  const a1 = (await sql('SELECT * FROM ads_customers WHERE identity_key = $1', [ids.person('ledger.marker.a1@example.invalid')]))[0];
  ck('a1, worked out by hand: first purchase $50 on the first-touch tags, 3 purchases, $180 in all; $80 by 30, 90 and 180 days, $180 by 365', a1.first_cents === 5000 && a1.first_utm_campaign === 'alpha-2026' && a1.first_utm_source === 'meta' && a1.purchases === 3 && a1.total_cents === 18000 && a1.v30 === 8000 && a1.v90 === 8000 && a1.v180 === 8000 && a1.v365 === 18000, JSON.stringify(a1));
  const a3 = (await sql('SELECT * FROM ads_customers WHERE identity_key = $1', [ids.person('ledger.marker.a3@example.invalid')]))[0];
  ck('a3, by hand: a purchase exactly 180 days after the first counts in the 180-day figure', a3.v180 === 9000 && a3.v90 === 5000 && a3.total_cents === 9000);
  const r3 = (await sql('SELECT * FROM ads_customers WHERE identity_key = $1', [ids.person('ledger.marker.r3@example.invalid')]))[0];
  ck('r3, by hand: the refunded purchase is skipped, so the first counted purchase is the $20 one, 30 days ago', r3.first_cents === 2000 && r3.purchases === 1);
  const r2 = (await sql('SELECT * FROM ads_customers WHERE identity_key = $1', [ids.person('ledger.marker.r2@example.invalid')]))[0];
  ck('r2, by hand: the refund is kept in the ledger but not counted: $40, one purchase', r2.total_cents === 4000 && r2.purchases === 1);
  ck('e2, by hand: the euro purchase is left out of the dollar total', (await sql('SELECT total_cents FROM ads_customers WHERE identity_key = $1', [ids.person('ledger.marker.e2@example.invalid')]))[0].total_cents === 3000);
}

say('-- (c) no person anywhere');
{
  const tables = await sql("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'ads_%' OR table_name LIKE 'alerts_%'");
  let hit = '', rowsSeen = 0;
  for (const t of tables) for (const r of await sql(`SELECT * FROM ${t.table_name}`)) { rowsSeen++; const text = JSON.stringify(r); if (MARKER.test(text.replace(/"[a-z_]*":null/g, ''))) hit += `${t.table_name}: ${text.slice(0, 160)}\n`; }
  ck(`no stored row in any Ads table (${rowsSeen} rows) holds an address, a name or a marker`, hit === '', hit.slice(0, 400));
  const cols = (await sql("SELECT column_name FROM information_schema.columns WHERE table_name IN ('ads_purchases', 'ads_customers')")).map(c => c.column_name);
  ck('the ledger tables have no column for an email, a name or a phone number', !cols.some(c => /mail|name$|^name|phone|first_name|last_name|address/.test(c) && c !== 'first_product'), cols.join());
  const st = JSON.stringify(await stateOf());
  ck('the notes row holds only counts, cursors, times and short plain notes', !MARKER.test(st) && st.length < 1500, `${st.length}`);
  const v = await C.customersView();
  ck('the whole page answer carries no address, name or marker', !MARKER.test(JSON.stringify(v)));
  ck('the server log (every console line of this run) holds none either', !out.some(l => MARKER.test(l.replace(/^ok .*$/, ''))), out.find(l => MARKER.test(l)) || '');
}

say('-- (d) the numbers on the page, against the hand-computed set and the oracle');
let view = await C.customersView();
{
  const g = (dim, label) => view.groups[dim].find(x => x.label === label);
  const al = g('campaign', 'alpha-2026');
  ck('alpha-2026: 8 customers, "Early sign" (between 5 and 14)', al.customers === 8 && al.reliability === 'early' && al.reliability_text === 'Early sign');
  ck('alpha: first purchase $50 each', al.first_avg_cents === 5000);
  ck('alpha, 30 days, by hand: 7 people are old enough, $380 / 7 = $54.29 each', al.windows[0].status === 'ok' && al.windows[0].eligible === 7 && al.windows[0].avg_cents === 5429, JSON.stringify(al.windows[0]));
  ck('alpha, 90 days, by hand: 5 people, $325 / 5 = $65 each', al.windows[1].status === 'ok' && al.windows[1].eligible === 5 && al.windows[1].avg_cents === 6500);
  ck('alpha, 180 days (3 old enough) and 365 days (1): "too early", with no number', al.windows[2].status === 'early' && al.windows[3].status === 'early' && al.windows[2].avg_cents === undefined && al.windows[3].eligible === undefined);
  ck('alpha, bought again: 4 of the 5 old enough for 90 days = 80%', al.repeat.status === 'ok' && al.repeat.eligible === 5 && al.repeat.rate === 80);
  ck('alpha, value so far: $615 (the later purchases do not move anyone to another group: first touch only)', al.total_cents === 61500 && al.value_avg_cents === 7688);
  const be = g('campaign', 'beta-2026'), no = g('campaign', 'No campaign tag');
  ck('beta-2026: 6 customers; 5 old enough for 30 days ($20 each); 90 days and "bought again" are too early (2 old enough)', be.customers === 6 && be.windows[0].eligible === 5 && be.windows[0].avg_cents === 2000 && be.windows[1].status === 'early' && be.repeat.status === 'early');
  ck('"No campaign tag": 5 customers, exactly the smallest group that shows; only 4 are old enough for 30 days, so that is too early', no.customers === 5 && no.windows[0].status === 'early' && !no.suppressed);
  for (const [label, why] of [['gamma-2026', '3 customers'], ['delta-2026', '4 customers'], ['epsilon-2026', '1 customer']]) {
    const x = g('campaign', label);
    ck(`${label} (${why}) is shown as "fewer than 5 people" and carries no number at all`, x.suppressed === true && x.text === 'fewer than 5 people' && Object.keys(x).sort().join() === 'key,label,suppressed,text', JSON.stringify(x));
  }
  ck('a customer who first bought with beta-2026 later is not counted in beta (a1 bought with beta-2026 on a later purchase)', be.customers === 6);
  let all = true, n = 0;
  for (const dim of ['campaign', 'medium', 'product']) for (const row of view.groups[dim]) {
    if (row.suppressed) { const o = groupOracle(E, dim, row.label); if (o.n >= 5 || o.n === 0) { all = false; say('   (bad suppression)', dim, row.label, o.n); } continue; }
    const o = groupOracle(E, dim, row.label); n++;
    const ok = row.customers === o.n && row.first_avg_cents === o.first_avg && row.total_cents === o.total && row.windows.every(w => (w.status === 'early') === (o.win(w.days).e < 5) && (w.status === 'early' || (w.eligible === o.win(w.days).e && w.avg_cents === o.win(w.days).avg)))
      && (row.repeat.status === 'early' ? o.rep.e < 5 : row.repeat.eligible === o.rep.e && row.repeat.rate === Math.round(1000 * o.rep.r / o.rep.e) / 10);
    if (!ok) { all = false; say('   (differs)', dim, row.label, JSON.stringify(row).slice(0, 300), JSON.stringify({ n: o.n, f: o.first_avg, t: o.total, w: [30, 90, 180, 365].map(x => o.win(x)), rep: o.rep })); }
  }
  ck(`every group on the page (${n} shown, in three groupings) agrees with an independent calculation from the plain list of who bought what`, all && n >= 8);
  const prod = view.groups.product;
  ck('by first product: Meditation Pass 8, Spanda Intensive 6, "Kali: the dark mother" 8 (gamma and no-tag), Refund Test Product 5', ['Meditation Pass', 'Spanda Intensive', 'Kali: the dark mother', 'Refund Test Product'].map(l => prod.find(x => x.label === l)?.customers).join() === '8,6,8,5');
  const med = view.groups.medium;
  ck('by source and medium: "meta / paid_social" 8, "email / newsletter" 6, "ig / social" 3 (too few), and the untagged ones together as "No source or medium tag"', med.find(x => x.label === 'meta / paid_social').customers === 8 && med.find(x => x.label === 'email / newsletter').customers === 6 && med.find(x => x.label === 'ig / social').suppressed === true && !!med.find(x => x.label === 'No source or medium tag'));
  ck('the coverage says how far back sales go and how many customers', view.coverage.customers === E.length && view.coverage.from === SY.addDays(SY.nyDate(), -400) && view.coverage.importing === false && !!view.coverage.last_read_at, JSON.stringify(view.coverage));
  const txt = view.notes.join(' ');
  ck('the notes say, in plain words, what was kept apart: refunds (3), another currency (2), the sale shown twice (1), a free purchase (1), and purchases with no address (2)', /3 refunded or cancelled purchases are kept but not counted/.test(txt) && /2 purchases were paid in a currency other than US dollars/.test(txt) && /1 purchase looks like the same sale shown in both Kit and Circle/.test(txt) && /1 free purchase \(nothing paid\) is not counted/.test(txt) && /2 purchases had no email address or no date/.test(txt), txt);
}

say('-- (e) running it again changes nothing; a later refund is picked up');
{
  const before = JSON.stringify([await sql('SELECT * FROM ads_purchases ORDER BY source, txn_key'), await sql('SELECT * FROM ads_customers ORDER BY identity_key')]);
  const r = await C.runCustomers({ now: later(25) });
  const after = JSON.stringify([await sql('SELECT * FROM ads_purchases ORDER BY source, txn_key'), await sql('SELECT * FROM ads_customers ORDER BY identity_key')]);
  ck('a second whole pass reads every purchase again and changes nothing (no row new, none touched, not even its "updated" time)', r.kit.rows > 0 && r.changed === 0 && before === after);
  const quiet = await C.runCustomers({ now: later(26) });
  ck('run again straight away: "read recently", nothing is asked of Kit or Circle', quiet.kit.rows === 0 && quiet.circle.rows === 0 && /read recently/.test(quiet.note), quiet.note);
  const k = KIT.map(x => (x.who === 'a1' && x.ago === 100 ? { ...x, status: 'refunded' } : x));
  await world({ kit: k, circle: CIRCLE, pageSize: 7 });
  const r2 = await C.runCustomers({ now: later(50) });
  const ids = C.makeIds(), a1 = (await sql('SELECT * FROM ads_customers WHERE identity_key = $1', [ids.person('ledger.marker.a1@example.invalid')]))[0];
  ck('a purchase refunded since is marked refunded (not deleted) and stops counting: a1 is now 2 purchases and $80', r2.changed === 1 && a1.purchases === 2 && a1.total_cents === 8000 && a1.v365 === 8000 && (await sql('SELECT COUNT(*)::int AS n FROM ads_purchases'))[0].n === KIT.concat(CIRCLE).filter(x => !x.noEmail && x.status !== 'failed').length);
  await world({ kit: KIT, circle: CIRCLE, pageSize: 7 });
  await C.runCustomers({ now: later(75) });
  ck('and when the refund is undone at the source it counts again', (await sql('SELECT total_cents FROM ads_customers WHERE identity_key = $1', [ids.person('ledger.marker.a1@example.invalid')]))[0].total_cents === 18000);
}

say('-- (f) a tiny budget: resumable, and the same result as one go');
{
  const snap = async () => JSON.stringify([(await sql('SELECT source, txn_key, identity_key, "day"::text AS d, cents, currency, product, utm_campaign, utm_source, utm_medium, refunded, dup FROM ads_purchases ORDER BY source, txn_key')), (await sql('SELECT identity_key, first_day::text AS fd, first_cents, first_utm_campaign, purchases, total_cents, v30, v90, v180, v365 FROM ads_customers ORDER BY identity_key'))]);
  const whole = await snap();
  await wipe();
  process.env.ADS_CUSTOMERS_BUDGET_MS = '3500';
  await world({ kit: KIT, circle: CIRCLE, pageSize: 7, delayMs: 1000 });
  const runs = []; let cursorSeen = false, mid = null;
  for (let i = 0; i < 25; i++) {
    const t0 = Date.now(), r = await C.runCustomers({ now: new Date() }), ms = Date.now() - t0, st = await stateOf();
    runs.push({ ms, kit: r.kit.rows, circle: r.circle.rows, done: r.kit.done && r.circle.done });
    if (st.kit.reading && st.kit.cursor) cursorSeen = true;
    if (i === 0) mid = { customers: (await sql('SELECT COUNT(*)::int AS n FROM ads_customers'))[0].n, kit: st.kit.reading, rows: st.kit.rows };
    if (st.kit.first_pass_done_at && st.circle.first_pass_done_at) break;
  }
  delete process.env.ADS_CUSTOMERS_BUDGET_MS;
  ck('the first run stops by its deadline (about 3.5 seconds, not the whole read) with the first backfill part-way', runs[0].ms < 7000 && !runs[0].done && mid.kit === true && mid.rows > 0 && mid.rows < KIT.length, JSON.stringify(runs[0]));
  ck('what it had read is already saved and already in the customers table (saved as it goes)', mid.customers > 0 && mid.customers < E.length, JSON.stringify(mid));
  ck('a place to carry on from is kept in the notes (a Kit cursor), and every run stayed inside its budget', cursorSeen && runs.every(r => r.ms < 7000), JSON.stringify(runs));
  ck(`the backfill finished over several runs (${runs.length})`, runs.length >= 3 && runs.length < 25 && (await stateOf()).kit.first_pass_done_at !== '', JSON.stringify(runs));
  ck('and the finished ledger and customers are exactly what one run in one go made (no purchase twice, none lost)', (await snap()) === whole);
}

say('-- (g) Kit and Circle that cannot be read, or are slow');
{
  await wipe(); await world({ kit: KIT, circle: CIRCLE, pageSize: 50 });
  await fetch(`${MOCK}/__insights?kit=401`);
  const r = await C.runCustomers();
  ck('Kit refusing the key: a plain reason, no throw, Circle still read', r.ok && r.kit.note && /won’t let this key read purchases/.test(r.kit.note) && r.circle.done && !MARKER.test(JSON.stringify(r)), JSON.stringify(r));
  await fetch(`${MOCK}/__insights?kit=ok`);
  const ok = await C.runCustomers({ now: later(1) });
  ck('and the next run, with Kit answering again, carries on (nothing to unpick)', ok.kit.done);
  await wipe(); await world({ kit: KIT, circle: CIRCLE, pageSize: 50, circleMissing: true });
  const m = await C.runCustomers();
  const v = await C.customersView();
  ck('Circle with no purchases list: said plainly, not guessed; Kit still read; the view says so', m.circle.unavailable === true && /doesn’t offer a purchases list/.test(m.circle.note) && m.kit.done && v.notes.some(n => /doesn’t offer a purchases list/.test(n)) && v.circle.unavailable === true && v.coverage.importing === false);
  await world({ kit: KIT, circle: CIRCLE, pageSize: 5, delayMs: 2500 });
  const slow = await K.kitPurchasePages({ requestMs: 1600, perPage: 5 });
  ck('a Kit request that takes longer than its own limit gives up on that request (flagged), keeps the place to carry on from, and throws nothing', slow.requestTimedOut === true && slow.timedOut === true && slow.purchases.length === 0 && slow.next === '');
  const dl = await K.kitPurchasePages({ deadline: Date.now() + 1000, perPage: 5 });
  ck('with under a second and a half of the deadline left, it asks for nothing', dl.timedOut === true && dl.requestTimedOut === false && dl.pages === 0);
  const cp = await CP.circlePurchasePage({ page: 1, timeoutMs: 300 });
  ck('a slow Circle page says so in plain words and is not an error to throw', cp.ok === false && /took too long/.test(cp.note) && cp.timedOut === true);
  await world({ kit: KIT, circle: CIRCLE, pageSize: 7 });
}

say('-- (h) the spend beside a first campaign, under the unique-tag rule');
{
  await wipe(); await C.runCustomers();
  const mk = (name, tag, meta = 'meta_1') => S.createRow('campaigns', { name, goal: 'Purchase', status: 'live', utm: tag ? { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: tag } : {}, meta_campaign_id: meta });
  const a = await mk('Alpha launch', 'alpha-2026', 'meta_a'), b1 = await mk('Beta launch one', 'beta-2026', 'meta_b1'), b2 = await mk('Beta launch two', 'beta-2026', 'meta_b2'), g = await mk('Gamma launch', 'gamma-2026', 'meta_g'), none = await mk('No tag at all', '', 'meta_n');
  const T = SY.nyDate();
  await S.upsertResults([{ date: SY.addDays(T, -3), campaign_id: a.id, adset_id: 'ast_1', spend_cents: 25000 }, { date: SY.addDays(T, -2), campaign_id: a.id, adset_id: 'ast_1', spend_cents: 15000 }, { date: SY.addDays(T, -2), campaign_id: a.id, adset_id: 'ast_1', ad_id: 'adx_1', spend_cents: 15000 },
    { date: SY.addDays(T, -2), campaign_id: b1.id, adset_id: 'ast_2', spend_cents: 9900 }, { date: SY.addDays(T, -2), campaign_id: b2.id, adset_id: 'ast_3', spend_cents: 9900 }, { date: SY.addDays(T, -2), campaign_id: g.id, adset_id: 'ast_4', spend_cents: 5000 }]);
  const v = await C.customersView(), row = l => v.groups.campaign.find(x => x.label === l);
  const sp = row('alpha-2026').spend;
  ck('alpha-2026 (one Ops campaign has this tag): $400 spent (ad rows are not counted twice), 8 new customers, $50 per new customer, $76.88 of value so far each', sp.matched && sp.campaign === 'Alpha launch' && sp.spend_cents === 40000 && sp.customers === 8 && sp.cost_per_customer_cents === 5000 && sp.value_per_customer_cents === 7688, JSON.stringify(sp));
  ck('beta-2026 (two Ops campaigns share the tag): no spend is shown, and the page says why (the unique-tag rule)', row('beta-2026').spend.matched === false && /More than one Ops campaign uses this campaign tag/.test(row('beta-2026').spend.text) && row('beta-2026').spend.spend_cents === undefined);
  ck('gamma-2026 (matched, but too few customers): nothing about its spend either', row('gamma-2026').spend === undefined && row('gamma-2026').suppressed === true);
  ck('a group that no Ops campaign carries has no spend line, and no verdict words appear anywhere in the spend text', row('No campaign tag').spend === undefined && !/good|bad|should|worth it|profitable|pause|raise|waste/i.test(JSON.stringify(sp)));
  const st = await stateOf(); st.kit.first_pass_done_at = ''; const rr = (await S.peekRows('settings', { key: 'customers_state' }))[0]; await S.updateRow('settings', rr.id, { value: { ...st } });
  const part = (await C.customersView()).groups.campaign.find(x => x.label === 'alpha-2026').spend;
  ck('while the first read is unfinished the cost per new customer is not shown (it would be too high), and the page says it will come', part.cost_per_customer_cents === null && part.partial === true && part.spend_cents === 40000);
}

say('-- (i) preview asks nothing, keeps nothing; no secret, or a changed one, fails closed; not connected');
{
  await wipe(); await world({ kit: KIT, circle: CIRCLE, pageSize: 7 });
  const q0 = await stats(), t0 = (await sql('SELECT COUNT(*)::int AS n FROM ads_purchases'))[0].n;
  const pv = await C.runCustomers({ preview: true });
  const q1 = await stats();
  ck('a preview: says what a run would do for Kit and for Circle, makes no request to either, and keeps nothing', pv.preview === true && pv.ok && pv.would.kit && pv.would.circle && /Nothing was asked and nothing was kept/.test(pv.note) && q0.requests.kit === q1.requests.kit && q0.requests.circle === q1.requests.circle && (await sql('SELECT COUNT(*)::int AS n FROM ads_purchases'))[0].n === t0 && (await stateOf()) === undefined);
  await C.runCustomers();
  const before = JSON.stringify([await sql('SELECT * FROM ads_purchases ORDER BY source, txn_key'), await sql('SELECT * FROM ads_customers ORDER BY identity_key'), await stateOf()]);
  delete process.env.OPS_SECRET;
  const nr = await C.runCustomers({ now: later(25) });
  const nv = await C.customersView();
  ck('with no secret a run reads nothing, stores nothing, and says "Not set up" in plain words', nr.ok === false && nr.notSetUp === true && /^Not set up/.test(nr.note) && nr.kit.rows === 0 && JSON.stringify([await sql('SELECT * FROM ads_purchases ORDER BY source, txn_key'), await sql('SELECT * FROM ads_customers ORDER BY identity_key'), await stateOf()]) === before);
  ck('and the page data says Not set up, with no groups and no counts', nv.key.ok === false && /^Not set up/.test(nv.key.note) && nv.groups === null && nv.coverage === null);
  ck('a preview with no secret says so too, asking nothing', (await C.runCustomers({ preview: true })).notSetUp === true);
  process.env.CUSTOMER_KEY_SECRET = 'a-different-secret-appears-later';
  const kc = await C.runCustomers({ now: later(25) });
  ck('a changed secret is noticed: nothing new is read, nothing is changed, and the page says why', kc.ok === false && kc.keyChanged === true && /could not be matched with the old ones/.test(kc.note) && JSON.stringify([await sql('SELECT * FROM ads_purchases ORDER BY source, txn_key'), await sql('SELECT * FROM ads_customers ORDER BY identity_key'), await stateOf()]) === before);
  ck('and the page still shows what was read, with that note', (await C.customersView()).notes.some(n => /could not be matched with the old ones/.test(n)));
  delete process.env.CUSTOMER_KEY_SECRET; process.env.OPS_SECRET = OPS;
  const kit = process.env.KIT_API_KEY, circ = process.env.CIRCLE_API_TOKEN;
  delete process.env.KIT_API_KEY; delete process.env.CIRCLE_API_TOKEN;
  const nc = await C.runCustomers({ now: later(25) }), vv = await C.customersView();
  ck('with neither Kit nor Circle connected a run says so and does nothing; the view says neither is connected', nc.kit.connected === false && nc.circle.connected === false && nc.changed === 0 && vv.kit.connected === false && vv.circle.connected === false);
  process.env.KIT_API_KEY = kit; process.env.CIRCLE_API_TOKEN = circ;
  await world({ kit: KIT, circle: CIRCLE, pageSize: 7 });
  const ls = await (await fetch(`${MOCK}/__ledger?reset=1`)).json();
  ck('the mock world is cleared at the end', ls.set === false);
}


// Why the database couldn't be used: plain words, with keys and addresses taken out
{
  const { dbReason } = await import('../../lib/ops/adsdb.js');
  const secret = 'postgres://user:hunter2hunter2hunter2hunter2@ep-cool-123.us-east-2.aws.neon.tech/db';
  ck('db reason: no address set', /DATABASE_URL\) is not set/.test(dbReason(new Error('The database isn’t connected (DATABASE_URL is not set).'))));
  ck('db reason: a changed password is named as such', /password may have been changed/.test(dbReason(new Error('password authentication failed for user "neondb_owner"'))));
  ck('db reason: a limit or paused project', /limit was reached or the project is paused/.test(dbReason(new Error('Your project has exceeded the compute time quota'))));
  ck('db reason: no answer in time', /didn’t answer in time/.test(dbReason(new Error('fetch failed'))));
  ck('db reason: too many connections', /too many connections/.test(dbReason(new Error('sorry, too many connections already'))));
  const leak = dbReason(new Error(`connection to ${secret} failed with token ${'a'.repeat(40)}`));
  ck('db reason: no address, key or password gets through', !/hunter2|neon\.tech|postgres:|a{24}/i.test(leak), leak);
  ck('db reason: always a short plain sentence, even with nothing to go on', dbReason(null).length > 0 && dbReason(new Error('x'.repeat(500))).length < 220);
}

say(`${good} ok, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
