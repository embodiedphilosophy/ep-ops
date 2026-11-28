// Ads › Customer value, the revenue sheet as the primary source, and Repeat buying (lib/ops/adscustomers.js, lib/ops/adsretention.js), in node on PGlite and the mocks (:4555: the Google Sheets stand-in with a
// Transactions tab set by /__txns, and the Kit and Circle stand-ins). `source scripts/ops-test/env.sh`, run.sh running. Nothing real is contacted.
// Covers: headings found by name (columns shuffled, an extra column, the headings on another row); a missing heading says which; a sheet that can't be read (no tab, 403, no sales yet) falls back to Kit and Circle;
// a readable sheet is the ONLY source (Kit and Circle are not asked: the mocks count their requests) and replaces what an earlier Kit and Circle read left (no double counting); stays the source when Google fails later;
// idempotent re-reads and a refund filled in later; resumable under a tiny budget with the same result as one go; no address, Stripe customer id, notes or name anywhere (rows, state, answers, log);
// the numbers by hand and against an independent oracle; groups under 5 hidden; the repeat-buying cohorts, the next product, the ladder and the "what stands out" lines, by hand and against the oracle.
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
const S = await import('../../lib/ops/adsstore.js'), C = await import('../../lib/ops/adscustomers.js'), R = await import('../../lib/ops/adsretention.js'), { adsQuery: sql } = await import('../../lib/ops/adsdb.js');
const SY = await import('../../lib/ops/adssync.js');
const { KIT, CIRCLE } = await import('./ads-customers-world.mjs'), { HEAD, world, sheet } = await import('./ads-customers-ledger-world.mjs');
const post = (path, body) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const txns = body => post('/__txns', body), txnStats = () => fetch(`${MOCK}/__txns`).then(r => r.json()), txnsOff = () => fetch(`${MOCK}/__txns?reset=1`).then(r => r.json());
const kitWorld = body => post('/__ledger', body), stats = () => fetch(`${MOCK}/__ledger?stats=1`).then(r => r.json());
const later = h => new Date(Date.now() + h * 3600e3);
const wipe = async () => { for (const t of ['ads_purchases', 'ads_customers']) await sql(`DELETE FROM ${t}`); await sql("DELETE FROM ads_settings WHERE key = 'customers_state'"); };
const stateOf = async () => (await S.peekRows('settings', { key: 'customers_state' }, { limit: 1 }))[0]?.value;
const MARKER = /marker|example\.invalid|cus_MARKER|@/i;
const TODAY = SY.nyDate(), ago = n => SY.addDays(TODAY, -n);
const diff = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);   // days from b to a
const snap = async () => JSON.stringify([(await sql('SELECT source, txn_key, identity_key, "day"::text AS d, cents, currency, product, gateway, channel, utm_campaign, utm_source, utm_medium, refunded, dup FROM ads_purchases ORDER BY source, txn_key')),
  (await sql('SELECT identity_key, first_day::text AS fd, first_cents, first_product, first_channel, first_utm_campaign, first_utm_source, purchases, total_cents, v30, v90, v180, v365 FROM ads_customers ORDER BY identity_key'))]);

// ---- An independent oracle, from the specs alone (the plain way: no SQL, none of the app's helpers)
const WORLD = world();
function customersOf(list) {
  const rows = [];
  for (const x of list) {
    if (x.noId || x.noEmail || (typeof x.when === 'string' && !/^\d{4}-\d\d-\d\d$/.test(x.when))) continue;
    const gross = Math.round(x.gross * 100), refunds = Math.round((x.refunds || 0) * 100);
    rows.push({ who: x.who, day: typeof x.when === 'number' ? ago(x.when) : x.when, cents: Math.max(0, gross - refunds), refunded: gross > 0 && refunds >= gross, gw: x.gw || 'Stripe', product: x.product || 'Other', channel: x.channel || '', src: x.src || '', camp: x.camp || '' });
  }
  const counted = rows.filter(r => r.cents > 0 && !r.refunded), by = new Map();
  for (const r of counted) { const k = `${r.who}|${r.day}|${r.cents}`; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const kept = [];
  for (const g of by.values()) {
    const gws = [...new Set(g.map(r => r.gw))];
    if (gws.length === 1) { kept.push(...g); continue; }
    const n = gw => g.filter(r => r.gw === gw).length, win = gws.sort((a, b) => n(b) - n(a) || (a === 'Stripe' ? -1 : 1))[0];
    kept.push(...g.filter(r => r.gw === win));
  }
  const people = new Map();
  for (const r of kept) { if (!people.has(r.who)) people.set(r.who, []); people.get(r.who).push(r); }
  return [...people.entries()].map(([who, ps]) => {
    ps.sort((a, b) => a.day.localeCompare(b.day));
    const f = ps[0], v = n => ps.filter(p => diff(p.day, f.day) <= n).reduce((t, p) => t + p.cents, 0), days = [...new Set(ps.map(p => p.day))];
    const later = ps.find(p => p.day > f.day);
    return { who, first: f.day, first_ago: diff(TODAY, f.day), camp: f.camp, src: f.src === 'Before tracking' ? 'before-tracking' : f.src, product: f.product, channel: f.channel, first_cents: f.cents, n: ps.length, days: days.length, total: v(1e9), v30: v(30), v90: v(90), v180: v(180), v365: v(365),
      second: later ? { day: later.day, product: later.product, gap: diff(later.day, f.day) } : null, last: ps[ps.length - 1].day };
  });
}
const E = customersOf(WORLD);
const labelOf = (dim, p) => dim === 'campaign' ? p.camp || 'No campaign tag' : dim === 'medium' ? (p.src === 'before-tracking' ? 'Before tracking' : p.src || 'No source or medium tag') : dim === 'channel' ? p.channel || 'Not recorded' : p.product;
const groupOracle = (people, dim, label) => {
  const ps = people.filter(p => labelOf(dim, p) === label), elig = n => ps.filter(p => p.first_ago >= n), avg = (arr, f) => Math.round(arr.reduce((t, p) => t + p[f], 0) / arr.length);
  return { n: ps.length, first_avg: ps.length ? avg(ps, 'first_cents') : 0, total: ps.reduce((t, p) => t + p.total, 0), win: n => ({ e: elig(n).length, avg: elig(n).length ? avg(elig(n), 'v' + n) : 0 }), rep: { e: elig(90).length, r: elig(90).filter(p => p.n >= 2).length } };
};
const monthEnd = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const pc = (a, b) => Math.round(1000 * a / b) / 10;
const med = a => { const s = [...a].sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
function retentionOracle(people) {
  const months = [...new Set(people.map(p => p.first.slice(0, 7)))].sort(), cohorts = {};
  for (const m of months) {
    const ps = people.filter(p => p.first.slice(0, 7) === m), old = w => SY.addDays(monthEnd(m), w) <= TODAY, again = w => ps.filter(p => p.second && p.second.gap <= w).length;
    cohorts[m] = { n: ps.length, win: Object.fromEntries([30, 90, 180, 365].map(w => [w, old(w) ? again(w) : null])), still: old(90) ? ps.filter(p => p.last >= ago(90) && p.last > p.first).length : null };
  }
  const nexts = {};
  for (const fp of [...new Set(people.map(p => p.product))]) {
    const ps = people.filter(p => p.product === fp);
    if (ps.length < 5) continue;
    const seconds = {}; let none = 0;
    for (const p of ps) { if (!p.second) { none++; continue; } (seconds[p.second.product] ||= []).push(p.second.gap); }
    const shown = Object.entries(seconds).filter(([, g]) => g.length >= 5), other = Object.entries(seconds).filter(([, g]) => g.length < 5).flatMap(([, g]) => g);
    nexts[fp] = { total: ps.length, shown: Object.fromEntries(shown.map(([k, g]) => [k, { n: g.length, med: med(g) }])), other: other.length ? { n: other.length, med: med(other) } : null, none };
  }
  const ladder = {};
  for (const p of people) { const k = Math.min(p.days, 4); (ladder[k] ||= []).push(p.total); }
  return { cohorts, nexts, ladder };
}

await S.ensureAdsTables();
const ids = C.makeIds();

say('-- (a) reading the sheet: headings by name, money, dates, and what a row becomes');
{
  const h = C.findHeadings(sheet());
  ck('the headings are found on row 3, all needed ones present, none missing', h.row === 3 && h.lacking.length === 0 && h.without.length === 0 && h.at.date === 0 && h.at.email === 14 && h.at.campaign === 16, JSON.stringify(h));
  const shuffled = [...HEAD, 'Extra'].sort((a, b) => crypto.createHash('md5').update(a).digest('hex').localeCompare(crypto.createHash('md5').update(b).digest('hex')));
  const h2 = C.findHeadings(sheet(world(), { order: shuffled, titleRows: 5 }));
  ck('shuffled columns, an extra column and the headings on row 6: still found, by name', h2.row === 6 && h2.lacking.length === 0 && h2.at.email === shuffled.indexOf('Email') && h2.at.stripe === shuffled.indexOf('Stripe Charge ID'), JSON.stringify(h2));
  const h3 = C.findHeadings(sheet(world(), { skip: ['Refunds', 'Email'] }));
  ck('a missing heading is named: Refunds and Email', h3.lacking.join() === 'Refunds,Email', JSON.stringify(h3));
  ck('missing useful headings are listed but do not stop it', C.findHeadings(sheet(world(), { skip: ['Campaign', 'Channel'] })).without.join() === 'Channel,Campaign' && C.findHeadings(sheet(world(), { skip: ['Campaign'] })).lacking.length === 0);
  ck('rows that are not headings at all: nothing found, every needed heading named', C.findHeadings([['hello'], ['world', 'x']]).lacking.length === 6 && C.findHeadings([]).row === 0);
  ck('headings are matched ignoring case and extra spaces', C.findHeadings([['  stripe  charge id', 'DATE', 'Gross', 'refunds', 'EMAIL', 'paypal capture id']]).lacking.length === 0);
  const d = C.sheetDate;
  ck('dates: 2026-01-15, 2026-01-15 21:30:05, 1/5/2026, Jan 15, 2026 and a serial number', d('2026-01-15').day === '2026-01-15' && d('2026-01-15 21:30:05').time === '21:30:05' && d('1/5/2026').day === '2026-01-05' && d('Jan 15, 2026').day === '2026-01-15' && d('46037').day === '2026-01-15', JSON.stringify([d('2026-01-15'), d('1/5/2026'), d('Jan 15, 2026'), d('46037')]));
  ck('dates that are nothing, or not a real day, are refused', d('') === null && d('soon') === null && d('2026-02-30') === null && d('13/45/2026') === null && d('1850-01-01') === null);
  const row = (o = {}) => { const base = { Date: '2026-03-02', Gateway: 'Stripe', Gross: '$1,234.50', Fees: '$40.00', Refunds: '', Product: 'YTT', Channel: 'SamCart', Customer: 'cus_MARKERx', Notes: 'Ledger Marker x bought something', 'Stripe Charge ID': 'ch_MARKER_1', 'PayPal Capture ID': '', Email: ' Jane.Doe@Example.invalid ', Source: 'Before tracking', Campaign: 'Spring-2026', ...o }; return HEAD.map(k => base[k] ?? ''); };
  const at = C.findHeadings([HEAD]).at, f = (o, ids_ = ids) => C.fromLedger(row(o), at, ids_);
  const a = f({}).row;
  ck('a row becomes the ledger shape: $1,234.50 = 123450 cents, USD, product and channel, "Before tracking" kept as a source tag, the campaign tag, not refunded', a.cents === 123450 && a.currency === 'USD' && a.product === 'YTT' && a.channel === 'SamCart' && a.utm_source === 'before-tracking' && a.utm_campaign === 'spring-2026' && a.refunded === false && a.source === 'ledger' && a.gateway === 'stripe' && a.day === '2026-03-02');
  ck('the identity key is the lower-cased, trimmed address under the private key; the transaction key is the scrambled charge id', a.identity_key === ids.person('jane.doe@example.invalid') && a.txn_key === ids.txn('stripe', 'ch_MARKER_1') && /^[0-9a-f]{64}$/.test(a.txn_key));
  ck('NOTHING of the address, the Stripe customer id or the notes is in what is kept', !MARKER.test(JSON.stringify(a).replace(/"txn_key":"[0-9a-f]+"/, '')) && !JSON.stringify(a).includes('Jane') && !JSON.stringify(a).includes('Ledger'), JSON.stringify(a));
  ck('the value is Gross minus Refunds, fees ignored: $100 gross, $40 refunded, $3 fee = $60', f({ Gross: '$100.00', Refunds: '$40.00', Fees: '$3.00' }).row.cents === 6000);
  ck('Refunds at or above Gross mark it refunded and worth nothing; a refund written as a negative number counts the same', f({ Gross: '$50', Refunds: '$50' }).row.refunded === true && f({ Gross: '$50', Refunds: '$50' }).row.cents === 0 && f({ Gross: '$50', Refunds: '-$50.00' }).row.refunded === true && f({ Gross: '$50', Refunds: '(50.00)' }).row.cents === 0);
  ck('a negative gross is never a sale', f({ Gross: '($12.00)' }).row.cents === 0 && f({ Gross: '-12' }).row.cents === 0);
  ck('a PayPal row with no Stripe id uses the capture id, scrambled differently, and says paypal', f({ 'Stripe Charge ID': '', 'PayPal Capture ID': 'PPC1', Gateway: '' }).row.gateway === 'paypal' && f({ 'Stripe Charge ID': '—', 'PayPal Capture ID': 'PPC1' }).row.txn_key === ids.txn('paypal', 'PPC1') && ids.txn('paypal', 'x') !== ids.txn('stripe', 'x'));
  ck('neither id: skipped as no_id; no date: no_time; no or bad address: no_email; an empty row is nothing at all', f({ 'Stripe Charge ID': '' }).skip === 'no_id' && f({ Date: '' }).skip === 'no_time' && f({ Email: '' }).skip === 'no_email' && f({ Email: 'not an address' }).skip === 'no_email' && C.fromLedger([], at, ids).blank === true);
  ck('only tag-shaped campaign and source text is kept; anything else is "no tag"; a product or channel with an address in it is dropped', f({ Campaign: 'Not A Tag!', Source: 'jane@x.invalid' }).row.utm_campaign === '' && f({ Source: 'jane@x.invalid' }).row.utm_source === '' && f({ Product: 'Name with a@b.invalid', Channel: 'x@y.invalid' }).row.product === 'Other' && f({ Channel: 'x@y.invalid' }).row.channel === '');
}

say('-- (b) a sheet that can be read replaces an earlier Kit and Circle read: nothing is counted twice, and Kit and Circle are not asked');
await wipe(); await txnsOff();
await kitWorld({ kit: KIT, circle: CIRCLE, pageSize: 50 });
{
  const r = await C.runCustomers();
  const v = await C.customersView();
  ck('with no Transactions tab the sheet is said to be unreadable, plainly, and Kit and Circle are read as before', r.ok && r.ledger.unavailable === true && /no “Transactions” tab/.test(r.ledger.note) && /Kit and Circle instead/.test(r.ledger.note) && r.kit.done && r.circle.done, JSON.stringify(r.ledger));
  ck('the page says so too: Kit and Circle are the source, with the sheet\'s note, no channel grouping', v.mode === 'kit_circle' && /Kit and Circle/.test(v.mode_text) && v.notes.some(n => /no “Transactions” tab/.test(n)) && v.groups.channel === undefined && v.coverage.customers === 27);
  ck('the Kit and Circle rows are in the ledger now (source kit and circle)', (await sql("SELECT COUNT(*)::int AS n FROM ads_purchases WHERE source IN ('kit', 'circle')"))[0].n > 30);
  await txns({ values: sheet() });
  const q0 = await stats(), t0 = (await txnStats()).reads.length;
  const r2 = await C.runCustomers({ now: later(1) });
  const q1 = await stats(), st = await stateOf();
  ck('now the sheet can be read: it is read to the end, in one chunk after the headings', r2.ok && r2.ledger.done === true && r2.ledger.rows === WORLD.length && r2.ledger.unavailable === false && (await txnStats()).reads.length - t0 === 2, JSON.stringify(r2.ledger));
  ck('Kit and Circle were NOT asked at all (the mocks saw no purchases request, though they have purchases to give), and the run did not even look at them', q1.requests.kit === q0.requests.kit && q1.requests.circle === q0.requests.circle && r2.kit.rows === 0 && r2.circle.rows === 0);
  ck('every row of the earlier Kit and Circle read is gone: only ledger rows remain, and no customer from the old read is left', (await sql("SELECT COUNT(*)::int AS n FROM ads_purchases WHERE source <> 'ledger'"))[0].n === 0 && (await sql('SELECT COUNT(*)::int AS n FROM ads_customers'))[0].n === E.length, `${(await sql('SELECT COUNT(*)::int AS n FROM ads_customers'))[0].n} vs ${E.length}`);
  ck('the notes say the sheet is the source (confirmed), with where it is up to', st.ledger.confirmed === true && st.ledger.first_pass_done_at && st.ledger.reading === false && st.ledger.row === 0 && st.ledger.header_row === 3);
  const again = await C.runCustomers({ now: later(2) });
  ck('run again straight away: "read recently", no request to the sheet or to Kit or Circle', again.ledger.rows === 0 && /Revenue sheet: read recently/.test(again.note) && (await txnStats()).reads.length - t0 === 2 && (await stats()).requests.kit === q0.requests.kit);
}

say('-- (c) the stored rows, and the numbers on the page, against the hand-computed set and the oracle');
let view = await C.customersView();
{
  const rows = await sql('SELECT * FROM ads_purchases');
  const usable = WORLD.length - 4;
  ck(`every usable row is in the ledger (${usable}: the refunded, the free and the PayPal copy included; the 4 unusable rows are not)`, rows.length === usable && rows.every(r => r.source === 'ledger'), `${rows.length}`);
  const st = await stateOf(), sk = st.ledger.skipped;
  ck('the unusable rows are counted, not stored: 2 with neither id, 1 with no address, 1 with no date', sk.no_id === 2 && sk.no_email === 1 && sk.no_time === 1 && sk.same_id === 0, JSON.stringify(sk));
  ck(`customers: ${E.length}; r1 (fully refunded) and f1 (free) are not customers`, view.coverage.customers === E.length && (await sql('SELECT COUNT(*)::int AS n FROM ads_customers WHERE identity_key = ANY($1::text[])', [['r1', 'f1'].map(w => ids.person(`${w}.marker@example.invalid`))]))[0].n === 0);
  ck('exactly one of the two copies of the sale on Stripe and PayPal is flagged a duplicate (the PayPal one); the two equal Stripe charges both count', (await sql('SELECT gateway FROM ads_purchases WHERE dup')).map(r => r.gateway).join() === 'paypal' && (await sql('SELECT purchases, total_cents FROM ads_customers WHERE first_utm_campaign = $1', ['epsilon-2026']))[0].total_cents === 2000);
  const cu = who => sql('SELECT * FROM ads_customers WHERE identity_key = $1', [ids.person(`${who}.marker@example.invalid`)]).then(r => r[0]);
  const a1 = await cu('a1'), r2 = await cu('r2'), r3 = await cu('r3'), d1 = await cu('d1');
  ck('a1 by hand: $50 first, 3 purchases, $180; $80 by 30, 90 and 180 days, $180 by 365; first channel SamCart, tag alpha-2026, source meta', a1.first_cents === 5000 && a1.purchases === 3 && a1.total_cents === 18000 && a1.v30 === 8000 && a1.v90 === 8000 && a1.v180 === 8000 && a1.v365 === 18000 && a1.first_channel === 'SamCart' && a1.first_utm_campaign === 'alpha-2026' && a1.first_utm_source === 'meta' && a1.first_product === 'Meditation Pass');
  ck('r2 by hand: gross $100 less $40 refunded = $60; the later fully refunded purchase is kept but not counted', r2.purchases === 1 && r2.total_cents === 6000 && r2.first_cents === 6000);
  ck('r3 by hand: the refunded first purchase is passed over, so the first counted one is the $20 purchase', r3.first_cents === 2000 && r3.purchases === 1);
  ck('d1 by hand: the sale on both gateways counts once: $45, one purchase', d1.purchases === 1 && d1.total_cents === 4500);
  const m5 = await cu('m5'), a6 = await cu('a6');
  ck('m5 by hand: two purchases the same day plus one 10 days ago = 3 purchases, $75', m5.purchases === 3 && m5.total_cents === 7500 && a6.first_cents === 5000 && (await sql('SELECT gateway FROM ads_purchases WHERE identity_key = $1', [a6.identity_key]))[0].gateway === 'paypal');
  const g = (dim, label) => view.groups[dim].find(x => x.label === label);
  const al = g('campaign', 'alpha-2026');
  ck('alpha-2026 by hand: 8 customers, "Early sign"; 30 days 7 people $380 / 7 = $54.29; 90 days 5 people $325 / 5 = $65; 180 and 365 days too early; bought again 4 of 5 = 80%; value so far $615', al.customers === 8 && al.reliability === 'early' && al.windows[0].eligible === 7 && al.windows[0].avg_cents === 5429 && al.windows[1].eligible === 5 && al.windows[1].avg_cents === 6500 && al.windows[2].status === 'early' && al.windows[3].status === 'early' && al.repeat.rate === 80 && al.total_cents === 61500, JSON.stringify(al));
  ck('the campaign groups: alpha 8, beta 6, "No campaign tag" 24 (everyone from before tracking and the later purchases: a blank campaign is "No campaign tag")', al.customers === 8 && g('campaign', 'beta-2026').customers === 6 && g('campaign', 'No campaign tag').customers === 24 && g('campaign', 'No campaign tag').reliability === 'enough');
  ck('gamma (3), delta (3) and epsilon (1) are "fewer than 5 people" with no number', ['gamma-2026', 'delta-2026', 'epsilon-2026'].every(l => g('campaign', l).suppressed === true && Object.keys(g('campaign', l)).sort().join() === 'key,label,suppressed,text'));
  ck('by source: "Before tracking" 24 (a heading, not a campaign), "meta" 12, "email" 6, "ig" 3 hidden; no "(none)" anywhere', g('medium', 'Before tracking').customers === 24 && g('medium', 'meta').customers === 12 && g('medium', 'email').customers === 6 && g('medium', 'ig').suppressed === true && !JSON.stringify(view.groups.medium).includes('(none)'), JSON.stringify(view.groups.medium.map(x => [x.label, x.customers])));
  ck('by product (the ledger\'s category): Meditation Pass 22, Kali 8, Spanda Intensive 6, Wisdom School 5, Refund Test Product 4 (hidden)', ['Meditation Pass', 'Kali: the dark mother', 'Spanda Intensive', 'Wisdom School'].map(l => g('product', l).customers).join() === '22,8,6,5' && g('product', 'Refund Test Product').suppressed === true);
  ck('how they first bought: SamCart 16, Circle 6, Stripe direct 23', g('channel', 'SamCart').customers === 16 && g('channel', 'Circle').customers === 6 && g('channel', 'Stripe direct').customers === 23, JSON.stringify(view.groups.channel?.map(x => [x.label, x.customers])));
  let all = true, n = 0;
  for (const dim of ['campaign', 'medium', 'product', 'channel']) for (const row of view.groups[dim]) {
    const o = groupOracle(E, dim, row.label);
    if (row.suppressed) { if (o.n >= 5 || o.n === 0) { all = false; say('   (bad suppression)', dim, row.label, o.n); } continue; }
    n++;
    const ok = row.customers === o.n && row.first_avg_cents === o.first_avg && row.total_cents === o.total && row.windows.every(w => (w.status === 'early') === (o.win(w.days).e < 5) && (w.status === 'early' || (w.eligible === o.win(w.days).e && w.avg_cents === o.win(w.days).avg)))
      && (row.repeat.status === 'early' ? o.rep.e < 5 : row.repeat.eligible === o.rep.e && row.repeat.rate === Math.round(1000 * o.rep.r / o.rep.e) / 10);
    if (!ok) { all = false; say('   (differs)', dim, row.label, JSON.stringify(row).slice(0, 300), JSON.stringify({ n: o.n, f: o.first_avg, t: o.total, rep: o.rep })); }
  }
  ck(`every group on the page (${n} shown, in four groupings) agrees with an independent calculation from the plain list of who bought what`, all && n >= 10);
  ck('the coverage says sales go back to the first date in the sheet, and the page says where sales come from', view.mode === 'ledger' && view.coverage.from === '2025-03-05' && view.mode_text === 'Sales are read from your revenue sheet (Stripe and PayPal).' && view.coverage.importing === false);
  const txt = view.notes.join(' ');
  ck('the notes say what was kept apart in plain words: sales before 5 Mar 2025 are only as complete as the sheet, refunds (3), the sale on both gateways, the free one, the 2 with no ids, the no-address and no-date rows', /Sales before 5 Mar 2025 are not in this/.test(txt) && /3 refunded or cancelled purchases are kept but not counted/.test(txt) && /same sale shown in both Stripe and PayPal/.test(txt) && /1 free purchase/.test(txt) && /2 purchases in the revenue sheet had neither a Stripe charge ID nor a PayPal capture ID/.test(txt) && /2 purchases had no email address or no date/.test(txt) && !/Kit and Circle (instead|only)/.test(txt), txt);
}

say('-- (d) running it again changes nothing; a refund filled in later is picked up (and only that row is touched)');
{
  const before = await snap(), upd0 = JSON.stringify(await sql('SELECT id, updated_at::text AS u FROM ads_purchases ORDER BY id'));
  const r = await C.runCustomers({ now: later(25) });
  ck('a second whole pass reads every row again and changes nothing: no row new, none touched, not even its "updated" time', r.ledger.rows === WORLD.length && r.changed === 0 && (await snap()) === before && JSON.stringify(await sql('SELECT id, updated_at::text AS u FROM ads_purchases ORDER BY id')) === upd0, JSON.stringify(r.ledger));
  const quiet = await C.runCustomers({ now: later(26) });
  ck('a run within the day: the sheet is not read again', quiet.ledger.rows === 0 && /read recently/.test(quiet.note));
  const l2 = world().map(x => (x.who === 'a1' && x.when === 100 ? { ...x, refunds: 100 } : x));
  await txns({ values: sheet(l2) });
  const r2 = await C.runCustomers({ now: later(50) }), a1 = (await sql('SELECT * FROM ads_customers WHERE identity_key = $1', [ids.person('a1.marker@example.invalid')]))[0];
  ck('a refund filled in at the sheet: that one row is marked refunded (not deleted), a1 is now 2 purchases and $80, and exactly one customer was touched', r2.changed === 1 && a1.purchases === 2 && a1.total_cents === 8000 && a1.v365 === 8000 && (await sql('SELECT COUNT(*)::int AS n FROM ads_purchases'))[0].n === WORLD.length - 4, JSON.stringify({ c: r2.changed, a1: a1.purchases }));
  const l3 = world().map(x => (x.who === 'a1' && x.when === 100 ? { ...x, refunds: 30 } : x));
  await txns({ values: sheet(l3) });
  await C.runCustomers({ now: later(75) });
  ck('a partial refund of $30 on that $100: counts $70, a1 is back to 3 purchases and $150', (await sql('SELECT purchases, total_cents FROM ads_customers WHERE identity_key = $1', [ids.person('a1.marker@example.invalid')]))[0].total_cents === 15000);
  await txns({ values: sheet() });
  await C.runCustomers({ now: later(100) });
  ck('and with the refund undone it counts in full again, exactly as before', (await snap()) === before);
}

say('-- (e) a tiny budget: resumable, and the same result as one go');
{
  const whole = await snap();
  await wipe();
  process.env.ADS_CUSTOMERS_BUDGET_MS = '3300'; process.env.ADS_LEDGER_CHUNK = '9';
  await txns({ values: sheet(), delayMs: 700 });
  const runs = []; let mid = null;
  for (let i = 0; i < 30; i++) {
    const t0 = Date.now(), r = await C.runCustomers({ now: new Date() }), ms = Date.now() - t0, st = await stateOf();
    runs.push({ ms, rows: r.ledger.rows, done: r.ledger.done, row: st.ledger.row });
    if (i === 0) mid = { customers: (await sql('SELECT COUNT(*)::int AS n FROM ads_customers'))[0].n, reading: st.ledger.reading, row: st.ledger.row, rows: st.ledger.rows };
    if (st.ledger.first_pass_done_at) break;
  }
  delete process.env.ADS_CUSTOMERS_BUDGET_MS; delete process.env.ADS_LEDGER_CHUNK;
  ck('the first run stops by its deadline (about 3.3 seconds, not the whole sheet) with a place to carry on from', runs[0].ms < 7000 && !runs[0].done && mid.reading === true && mid.row > 4 && mid.rows > 0 && mid.rows < WORLD.length, JSON.stringify({ r: runs[0], mid }));
  ck('what it had read is already saved and already in the customers table', mid.customers > 0 && mid.customers < E.length, JSON.stringify(mid));
  ck(`the read finished over several runs (${runs.length}), each inside its budget`, runs.length >= 3 && runs.length < 30 && runs.every(r => r.ms < 7000), JSON.stringify(runs));
  ck('and the finished ledger and customers are exactly what one run in one go made (no purchase twice, none lost)', (await snap()) === whole);
  await txns({ values: sheet() });
}

say('-- (f) a sheet that cannot be used: Kit and Circle are read instead, with the reason said plainly; once the sheet has worked it stays the source');
{
  const none = async (label, setup, test) => { await wipe(); await txnsOff(); await kitWorld({ kit: KIT, circle: CIRCLE, pageSize: 50 }); await setup(); const q0 = await stats(), r = await C.runCustomers({ now: new Date() }), v = await C.customersView(); const q1 = await stats(); test(r, v, q0, q1, label); };
  await none('403', () => txns({ values: sheet(), status: 403 }), (r, v, q0, q1) => {
    ck('the sheet refusing access: said plainly (not shared with the dashboard), Kit and Circle read instead, and the numbers are Kit and Circle\'s', r.ledger.unavailable && /isn’t shared with the dashboard/.test(r.ledger.note) && q1.requests.kit > q0.requests.kit && v.mode === 'kit_circle' && v.coverage.customers === 27 && !/permission/.test(JSON.stringify(v)), r.ledger.note);
  });
  await none('Refunds missing', () => txns({ values: sheet(world(), { skip: ['Refunds'] }) }), (r, v) => {
    ck('a missing heading is named in plain words, and Kit and Circle are used', r.ledger.unavailable && /no column headed “Refunds”/.test(r.ledger.note) && v.mode === 'kit_circle' && v.notes.some(n => /no column headed “Refunds”/.test(n)), r.ledger.note);
  });
  await none('two missing', () => txns({ values: sheet(world(), { skip: ['Email', 'Gross'] }) }), r => {
    ck('two missing headings are both named', /no columns headed “Gross”, “Email”/.test(r.ledger.note), r.ledger.note);
  });
  await none('no headings', () => txns({ values: [['Just a title'], ['and a note']] }), r => {
    ck('a tab with no headings at all says so', /Couldn’t find the column headings/.test(r.ledger.note), r.ledger.note);
  });
  await none('no sales yet', () => txns({ values: sheet([]) }), (r, v) => {
    ck('headings but no sales yet: not used (Kit and Circle are), and it says why; nothing was deleted', /no sales in it yet/.test(r.ledger.note) && v.mode === 'kit_circle' && v.coverage.customers === 27);
  });
  await none('Campaign and Channel missing', () => txns({ values: sheet(world(), { skip: ['Campaign', 'Channel'] }) }), (r, v) => {
    ck('only useful headings missing (Campaign, Channel): the sheet is still the source; the page says those groupings show everyone together; everyone is "No campaign tag" and channel "Not recorded"', r.ledger.done && v.mode === 'ledger' && v.notes.some(n => /no “Channel”, “Campaign” column/.test(n)) && v.groups.campaign.length === 1 && v.groups.campaign[0].label === 'No campaign tag' && v.groups.channel.length === 1 && v.groups.channel[0].label === 'Not recorded', JSON.stringify(v.notes));
  });
  // once confirmed, a bad moment at Google does not switch back
  await wipe(); await txnsOff(); await kitWorld({ kit: KIT, circle: CIRCLE, pageSize: 50 });
  await txns({ values: sheet() }); await C.runCustomers({ now: later(0) });
  const full = await snap(), q0 = await stats();
  await txns({ values: sheet(), status: 403 });
  const r = await C.runCustomers({ now: later(25) }), v = await C.customersView();
  ck('once the sheet has been read, a refusal later changes nothing: the same customers, still the revenue sheet, Kit and Circle still not asked, the page says what was read before is still shown', (await snap()) === full && v.mode === 'ledger' && r.ledger.unavailable === true && /What was read before is still shown/.test(r.ledger.note) && v.notes.some(n => /still shown/.test(n)) && (await stats()).requests.kit === q0.requests.kit);
  await txns({ values: sheet() });
  const back = await C.runCustomers({ now: later(26) });
  ck('and when the sheet answers again the next run reads it (it is tried every run while it could not be read) and the note goes', back.ledger.done === true && (await C.customersView()).notes.every(n => !/still shown/.test(n)) && (await snap()) === full);
}

say('-- (g) columns shuffled, an extra column, the headings on row 6: the same result');
{
  const whole = (await (async () => { await wipe(); await txns({ values: sheet() }); await C.runCustomers({ now: new Date() }); return snap(); })());
  const order = [...HEAD, 'Extra'].sort((a, b) => crypto.createHash('md5').update(b).digest('hex').localeCompare(crypto.createHash('md5').update(a).digest('hex')));
  await wipe(); await txns({ values: sheet(world(), { order, titleRows: 5 }) });
  const r = await C.runCustomers({ now: new Date() }), st = await stateOf();
  ck('the same customers and purchases from a differently laid out tab (found by heading), with the headings noted on row 6', r.ledger.done && st.ledger.header_row === 6 && (await snap()) === whole, JSON.stringify(r.ledger));
  await txns({ values: sheet() });
}

say('-- (h) a preview asks nothing and keeps nothing; no secret fails closed');
{
  await wipe(); await txns({ values: sheet() });
  const reads0 = (await txnStats()).reads.length, q0 = await stats();
  const pv = await C.runCustomers({ preview: true });
  ck('a preview: says the sheet would be tried first (Kit and Circle only if it can\'t be read), asks the sheet, Kit and Circle nothing, and keeps nothing', pv.preview && pv.would.ledger === true && pv.would.kit === true && /Revenue sheet: would be tried first/.test(pv.note) && /Nothing was asked and nothing was kept/.test(pv.note) && (await txnStats()).reads.length === reads0 && (await stats()).requests.kit === q0.requests.kit && (await sql('SELECT COUNT(*)::int AS n FROM ads_purchases'))[0].n === 0);
  await C.runCustomers({ now: new Date() });
  const pv2 = await C.runCustomers({ preview: true, now: later(1) });
  ck('after the sheet has been read, a preview says Kit and Circle would not be asked, and the sheet was read recently', pv2.would.kit === false && pv2.would.circle === false && pv2.would.ledger === false && /Sales come from the revenue sheet, so Kit and Circle would not be asked/.test(pv2.note) && /read recently/.test(pv2.note));
  const pv3 = await C.runCustomers({ preview: true, now: later(25) });
  ck('a day later, a preview says the whole Transactions tab would be read again', pv3.would.ledger === true && /would read the whole Transactions tab again/.test(pv3.note));
}

say('-- (i) no person anywhere: every stored row, every answer, every log line');
{
  const tables = await sql("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'ads_%' OR table_name LIKE 'alerts_%'");
  let hit = '', rowsSeen = 0;
  for (const t of tables) for (const r of await sql(`SELECT * FROM ${t.table_name}`)) { rowsSeen++; const text = JSON.stringify(r); if (MARKER.test(text.replace(/"[a-z_]*":null/g, ''))) hit += `${t.table_name}: ${text.slice(0, 160)}\n`; }
  ck(`no stored row in any Ads table (${rowsSeen} rows) holds an address, a Stripe customer id, notes, a name or a marker`, hit === '', hit.slice(0, 400));
  const cols = (await sql("SELECT column_name FROM information_schema.columns WHERE table_name IN ('ads_purchases', 'ads_customers')")).map(c => c.column_name);
  ck('the ledger tables have no column for an email, a Stripe customer, notes, a name or a phone number', !cols.some(c => /mail|name$|^name|phone|notes|customer_id|stripe|address/.test(c) && c !== 'first_product'), cols.join());
  const st = JSON.stringify(await stateOf());
  ck('the notes row holds only counts, cursors, times and short plain notes', !MARKER.test(st) && st.length < 2500, `${st.length}`);
  const v = await C.customersView(), rv = await R.retentionView();
  ck('the page answer and the repeat-buying answer carry no address, id, notes, name or marker, and no identity key', !MARKER.test(JSON.stringify(v)) && !MARKER.test(JSON.stringify(rv)) && !/\b[0-9a-f]{64}\b/.test(JSON.stringify([v, rv])));
  ck('the server log (every console line of this run) holds none either', !out.some(l => MARKER.test(l.replace(/^ok .*$/, ''))), out.find(l => MARKER.test(l)) || '');
  const err = await (async () => { await wipe(); await txns({ values: sheet(), status: 403 }); const r = await C.runCustomers({ now: new Date() }); await txns({ values: sheet() }); return JSON.stringify(r); })();
  ck('a failure reason is scrubbed: no address, link or long code', !/@|https?:|[0-9a-f]{40}/.test(err));
}

say('-- (j) Repeat buying: the cohorts, what they buy next and the ladder, by hand and against the oracle');
{
  await wipe(); await txns({ values: sheet() }); await C.runCustomers({ now: new Date() });
  const rv = await R.retentionView(), O = retentionOracle(E), coh = m => rv.cohorts.find(c => c.month === m);
  ck(`the answer: ${E.length} customers, from 2025-03-05, thresholds 5 and 15`, rv.exists && rv.customers === E.length && rv.from === '2025-03-05' && rv.thresholds.min_group === 5 && rv.thresholds.enough === 15);
  const w = (c, d) => c.windows.find(x => x.days === d);
  const mar = coh('2025-03');
  ck('March 2025 by hand: 6 customers; within 30 days 1 (16.7%), 90 days 2 (33.3%), 180 days 3 (50%), 365 days 4 (66.7%); still buying in the last 90 days 1 (16.7%): the same-day extra purchase is not "again"', mar.customers === 6 && [30, 90, 180, 365].map(d => `${w(mar, d).again}/${w(mar, d).rate}`).join() === '1/16.7,2/33.3,3/50,4/66.7' && mar.still.again === 1 && mar.still.rate === 16.7, JSON.stringify(mar));
  const apr = coh('2025-04');
  ck('April 2025 by hand: 5 customers; 30 days 1 (20%), 90 days 2 (40%: p2 bought again 89 days later), 180 days 2 (40%), 365 days 2 (40%); nobody in the last 90 days (0%)', apr.customers === 5 && [30, 90, 180, 365].map(d => `${w(apr, d).again}/${w(apr, d).rate}`).join() === '1/20,2/40,2/40,2/40' && apr.still.again === 0 && apr.still.rate === 0, JSON.stringify(apr));
  const sep = coh('2025-09');
  ck('September 2025 by hand: 5 customers; 30 days 4 (80%: one waited 31 days), 90 days 5 (100%), 180 and 365 days 5 (100%); none in the last 90 days', sep.customers === 5 && [30, 90, 180, 365].map(d => `${w(sep, d).again}/${w(sep, d).rate}`).join() === '4/80,5/100,5/100,5/100' && sep.still.again === 0);
  const may = coh('2025-05');
  ck('May 2025 has 3 customers: the row says "fewer than 5" and carries no number at all', may.suppressed === true && may.text === 'fewer than 5' && Object.keys(may).sort().join() === 'label,month,suppressed,text');
  let allC = true, shown = 0;
  for (const c of rv.cohorts) {
    const o = O.cohorts[c.month];
    if (!o) { allC = false; say('   (cohort not in the oracle)', c.month); continue; }
    if (o.n < 5) { if (!c.suppressed) { allC = false; say('   (should be hidden)', c.month); } continue; }
    shown++;
    const okW = [30, 90, 180, 365].every(d => (o.win[d] === null) === (w(c, d).status === 'early') && (o.win[d] === null || (w(c, d).again === o.win[d] && w(c, d).rate === pc(o.win[d], o.n))));
    if (c.customers !== o.n || !okW || (o.still === null) !== (c.still.status === 'early') || (o.still !== null && c.still.again !== o.still)) { allC = false; say('   (differs)', c.month, JSON.stringify(c), JSON.stringify(o)); }
  }
  ck(`every cohort (${rv.cohorts.length} months, ${shown} with numbers) agrees with the independent calculation, including which windows are old enough yet`, allC && rv.cohorts.length === Object.keys(O.cohorts).length && shown >= 4);
  const recent = rv.cohorts.filter(c => !c.suppressed && c.windows.some(x => x.status === 'early'));
  ck('a cohort that is not old enough for a window says "not old enough yet" for it, with no figure', recent.length > 0 && recent.every(c => c.windows.filter(x => x.status === 'early').every(x => x.text === 'not old enough yet' && x.rate === undefined)), `${recent.length}`);
  const nx = f => rv.next.find(x => x.first === f), row = (f, kind, name) => nx(f).rows.find(r => r.kind === kind && (!name || r.name === name));
  ck('first products shown are those with 5 or more customers: Meditation Pass 22, Kali 8, Spanda Intensive 6, Wisdom School 5 (Refund Test Product has 4: not shown), biggest first', rv.next.map(x => `${x.first}:${x.customers}`).join() === 'Meditation Pass:22,Kali: the dark mother:8,Spanda Intensive:6,Wisdom School:5', rv.next.map(x => `${x.first}:${x.customers}`).join());
  const sp = row('Meditation Pass', 'product', 'Spanda Intensive'), ot = row('Meditation Pass', 'other'), nn = row('Meditation Pass', 'none');
  ck('after Meditation Pass by hand: Spanda Intensive 7 (31.8%, median 30 days); "Other" 5 (22.7%: Sādhana 2, Meditation Pass 1 and Kali 2 are each under 5 so are folded, median 176 days); nothing yet 10 (45.5%)', sp.customers === 7 && sp.share === 31.8 && sp.median_gap_days === 30 && ot.customers === 5 && ot.share === 22.7 && ot.median_gap_days === 176 && nn.customers === 10 && nn.share === 45.5 && nx('Meditation Pass').rows.length === 3, JSON.stringify(nx('Meditation Pass')));
  ck('the folded products are not named anywhere in that group (Sādhana School, Kali, Meditation Pass as a second product)', !nx('Meditation Pass').rows.some(r => /Sādhana|Kali/.test(r.name)) && nx('Meditation Pass').rows.filter(r => r.name === 'Meditation Pass').length === 0);
  const wi = row('Wisdom School', 'product', 'Wisdom School');
  ck('after Wisdom School by hand: Wisdom School again 5 (100%, typically 30 days later), and no "nothing yet" row at all', wi.customers === 5 && wi.share === 100 && wi.median_gap_days === 30 && nx('Wisdom School').rows.length === 1);
  ck('Spanda Intensive (6 customers): Sādhana School bought by only 2, folded into "Other" which is 2 so says "fewer than 5"; nothing yet 4 says "fewer than 5" too, with no numbers', nx('Spanda Intensive').rows.every(r => r.few === true && r.text === 'fewer than 5' && r.customers === undefined && r.share === undefined) && nx('Spanda Intensive').rows.length === 2);
  const ka = nx('Kali: the dark mother');
  ck('Kali (8 customers): nothing yet 7 (87.5%); the one who bought Meditation Pass is folded into "Other" (fewer than 5)', ka.rows.find(r => r.kind === 'none').customers === 7 && ka.rows.find(r => r.kind === 'none').share === 87.5 && ka.rows.find(r => r.kind === 'other').few === true);
  let allN = true;
  for (const f of rv.next) {
    const o = O.nexts[f.first];
    if (!o || f.customers !== o.total) { allN = false; say('   (first differs)', f.first); continue; }
    for (const [name, v] of Object.entries(o.shown)) { const r = f.rows.find(x => x.kind === 'product' && x.name === name); if (!r || r.customers !== v.n || r.share !== pc(v.n, o.total) || r.median_gap_days !== v.med) { allN = false; say('   (second differs)', f.first, name); } }
    const r = f.rows.find(x => x.kind === 'other'); if (!!o.other !== !!r || (o.other && (o.other.n >= 5 ? r.customers !== o.other.n || r.median_gap_days !== o.other.med : r.few !== true))) { allN = false; say('   (other differs)', f.first); }
    const nr = f.rows.find(x => x.kind === 'none'); if ((o.none >= 5) ? nr.customers !== o.none : (o.none === 0 ? !!nr : nr.few !== true)) { allN = false; say('   (none differs)', f.first); }
    if (f.rows.filter(x => x.kind === 'product').length !== Object.keys(o.shown).length) { allN = false; say('   (rows differ)', f.first); }
  }
  ck('every "what they buy next" group agrees with the independent calculation (counts, shares, median days, the folding into Other)', allN && rv.next.length === Object.keys(O.nexts).length);
  const ld = k => rv.ladder.find(l => l.days === k);
  ck('the ladder by hand: 4 or more purchase days = 5 customers at $190 on average; 3 days = 2 customers (fewer than 5); 1 day 25 and 2 days 13 customers', ld(4).customers === 5 && ld(4).avg_cents === 19000 && ld(4).label === '4 or more' && ld(3).few === true && ld(3).customers === undefined && ld(1).customers === 25 && ld(2).customers === 13, JSON.stringify(rv.ladder));
  let allL = true;
  for (const k of [1, 2, 3, 4]) { const t = O.ladder[k] || [], l = ld(k); if (t.length < 5 ? !l.few : (l.customers !== t.length || l.avg_cents !== Math.round(t.reduce((a, b) => a + b, 0) / t.length))) { allL = false; say('   (ladder differs)', k); } }
  ck('every rung of the ladder agrees with the independent calculation', allL);
  const N90 = Object.entries(O.cohorts).filter(([, c]) => c.n >= 5 && c.win[90] !== null), n90 = N90.reduce((t, [, c]) => t + c.n, 0), r90 = N90.reduce((t, [, c]) => t + c.win[90], 0);
  const S90 = Object.entries(O.cohorts).filter(([, c]) => c.n >= 5 && c.still !== null), st = rv.stands.list;
  ck('"What stands out": three statements, written by code, each with its numbers (the repeat rates over the windows with 15 or more customers; the last 90 days; what comes after Meditation Pass), and no statement about the ladder (only 13 customers bought on 2 days: under 15)', st.length === 3 && /bought again within 90 days/.test(st[0]) && st[0].includes(`${pc(r90, n90)}% bought again within 90 days (${r90} of ${n90})`) && st[1] === `${pc(S90.reduce((t, [, c]) => t + c.still, 0), S90.reduce((t, [, c]) => t + c.n, 0))}% of customers whose first purchase was at least 90 days ago (${S90.reduce((t, [, c]) => t + c.still, 0)} of ${S90.reduce((t, [, c]) => t + c.n, 0)}) bought something again in the last 90 days.` && st[2] === 'After Meditation Pass, the most common next purchase is Spanda Intensive: 7 of 22 customers (31.8%), typically 30 days later.' && !st.some(s => /different days/.test(s)), JSON.stringify(st));
  ck('the statements give no advice and no causes', !st.some(s => /should|because|try|consider|need to|so that|means|due to|why/i.test(s)));
  ck('with no stand-out note when there are statements', rv.stands.note === '');
}

say('-- (k) too few customers: no statements, and the page says why');
{
  await wipe(); await txns({ values: sheet(world().filter(x => /^(a[1-6]|m[1-3])$/.test(x.who))) }); await C.runCustomers({ now: new Date() });
  const rv = await R.retentionView();
  ck('with 9 customers there are no "what stands out" statements, and the note says a statement needs at least 15 customers behind it', rv.exists && rv.customers === 9 && rv.stands.list.length === 0 && /at least 15 customers/.test(rv.stands.note), JSON.stringify(rv.stands));
  ck('with 9 customers the groups of 5 or more still show, smaller months are hidden', rv.cohorts.every(c => c.suppressed ? c.text === 'fewer than 5' && c.customers === undefined : c.customers >= 5));
  await wipe();
  const empty = await R.retentionView();
  ck('with nothing read yet, the answer says so (no groups, no numbers)', empty.exists === false && empty.cohorts.length === 0 && empty.next.length === 0 && empty.stands.list.length === 0);
  const nokey = process.env.OPS_SECRET; delete process.env.OPS_SECRET;
  const ns = await R.retentionView();
  process.env.OPS_SECRET = nokey;
  ck('with no secret, it says Not set up and shows nothing', ns.key.ok === false && /^Not set up/.test(ns.key.note) && ns.exists === false);
}

await txnsOff(); await fetch(`${MOCK}/__ledger?reset=1`);
say(`${good} ok, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
