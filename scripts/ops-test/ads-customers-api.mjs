// Ads › Customer value, at API level (needs the app on :3100, started by ads-customers.sh; the Kit and Circle mocks serve the designed world in ads-customers-world.mjs). `source env.sh`, then:
//   node ads-customers-api.mjs empty   nothing read yet: who may see it, the cron's gates, a preview that asks Kit and Circle nothing and keeps nothing, the empty answer
//   node ads-customers-api.mjs ledger  the designed revenue sheet (ads-customers-ledger-world.mjs) as the source: "Read the sales now" and the cron read it, Kit and Circle are not asked (they have purchases to give), the groups, the Repeat buying answer, roles, no person anywhere
//   node ads-customers-api.mjs full    "Read the sales now" and the cron read the world; the answers; the once-a-minute limit; no person, no key, no identity key anywhere (answers, pages, the app's log, the mock's log)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { KIT, CIRCLE } from './ads-customers-world.mjs';
import { sheet, world as ledgerWorld } from './ads-customers-ledger-world.mjs';

const PHASE = process.argv[2] || 'empty';
const B = 'http://localhost:3100', MOCK = 'http://localhost:4555';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0, good = 0;
const ck = (n, c, x = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, ck_ = DIR, body) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { Cookie: `ep_ops=${ck_}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch {} return { status: r.status, text, j, loc: r.headers.get('location') || '' }; };
const CRON = { Authorization: `Bearer ${process.env.CRON_SECRET}` };
const cron = (q = '', headers = CRON) => fetch(`${B}/api/ops/ads-customers-sync${q}`, { headers }).then(async r => ({ status: r.status, text: await r.text() })).then(r => ({ ...r, j: (() => { try { return JSON.parse(r.text); } catch { return {}; } })() }));
const view = async (c = DIR) => (await call('GET', '/api/ops/ads-customers', c)).j;
const txns = body => fetch(`${MOCK}/__txns`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()), txnStats = () => fetch(`${MOCK}/__txns`).then(r => r.json());
const stats = () => fetch(`${MOCK}/__ledger?stats=1`).then(r => r.json());
const world = () => fetch(`${MOCK}/__ledger`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kit: KIT, circle: CIRCLE, pageSize: 7 }) }).then(r => r.json());
const log = f => { try { return fs.readFileSync(path.join(here, 'out', f), 'utf8'); } catch { return ''; } };
const PERSON = /ledger[ .]marker|example\.invalid|LEDGER-MARKER/i, HEX64 = /\b[0-9a-f]{64}\b/;
const everyone = [['Floss', 'floss@example.com'], ['Irene', 'irene@example.com'], ['Ichha', 'ichha@example.com'], ['Carolyn (Publisher)', 'carolyn@example.com'], ['Stephanie', 'stephanie@example.com'], ['a teacher', 'abha@example.com']];

(async () => {
  const seen = [];
  const note = r => { seen.push(r.text); return r; };
  await world();

  if (PHASE === 'empty') {
    console.log('-- who may see it');
    for (const [who, email, want] of [['director (Jacob)', null, 200], ['Rebecka (Ads role)', 'rebecka@example.com', 200], ...everyone.map(([w, e]) => [w, e, 403])]) {
      const c = email ? cookie(email) : DIR;
      ck(`${who}: the API answers ${want}, and its write door ${want === 200 ? 'is open' : 'says 403'}`, (await call('GET', '/api/ops/ads-customers', c)).status === want && (want === 200 ? true : (await call('POST', '/api/ops/ads-customers', c, { action: 'run' })).status === 403));
      const pg = note(await call('GET', '/ops/ads?view=customers', c));
      ck(`${who}: the Customer value tab ${want === 200 ? 'opens, as the current tab' : 'is not reachable'}`, want === 200 ? pg.status === 200 && /aria-current="page">Customer value</.test(pg.text) : pg.status !== 200);
    }
    ck('the cron: no key 401, wrong key 401', (await cron('', {})).status === 401 && (await cron('?key=wrong', {})).status === 401);
    console.log('-- nothing read yet');
    const v = await view();
    ck('the answer says it is set up, Kit and Circle are connected, and nothing has been read (no groups, no counts)', v.key.ok === true && v.kit.connected && v.circle.connected && v.exists === false && v.groups === null && v.coverage === null, JSON.stringify(v));
    const q0 = await stats(), pre = await cron('?dry=1');
    ck('the preview: says what a run would do, asks Kit and Circle nothing, and keeps nothing (no table)', pre.status === 200 && pre.j.preview === true && pre.j.would.kit === true && pre.j.would.circle === true && /Nothing was asked and nothing was kept/.test(pre.j.note) && (await stats()).requests.kit === q0.requests.kit && (await stats()).requests.circle === q0.requests.circle && (await view()).exists === false);
    ck('an unknown action is refused', (await call('POST', '/api/ops/ads-customers', DIR, { action: 'delete' })).status === 400);
    ck('Kit and Circle were asked nothing at all, by any of that', (await stats()).requests.kit === 0 && (await stats()).requests.circle === 0);
  }

  if (PHASE === 'full') {
    console.log('-- reading the sales (the button, then the daily job)');
    const run = note(await call('POST', '/api/ops/ads-customers', DIR, { action: 'run' }));
    ck('“Read the sales now”: answers JSON, reads both sources to the end, and returns the page data', run.status === 200 && run.j.ok === true && run.j.run.kit.done === true && run.j.run.circle.done === true && run.j.view.exists === true && run.j.view.coverage.customers === 27, run.text.slice(0, 300));
    const again = await call('POST', '/api/ops/ads-customers', DIR, { action: 'run' });
    ck('a second press inside a minute is refused with 429, saying how long to wait', again.status === 429 && /only just read/.test(again.j.error) && again.j.wait > 0 && again.j.wait <= 60, JSON.stringify(again.j));
    const v = note(await call('GET', '/api/ops/ads-customers', DIR)).j;
    ck('the page data: 27 customers, 40 purchases read, nothing still being read, by first campaign tag with alpha-2026 at 8', v.coverage.customers === 27 && v.coverage.purchases === 40 && v.coverage.importing === false && v.groups.campaign.find(g => g.label === 'alpha-2026').customers === 8);
    const small = v.groups.campaign.filter(g => g.suppressed);
    ck('groups of fewer than 5 customers (gamma, delta, epsilon) have no numbers in the answer, only "fewer than 5 people"', small.length === 3 && small.every(g => g.text === 'fewer than 5 people' && Object.keys(g).sort().join() === 'key,label,suppressed,text'));
    const rb = (await call('GET', '/api/ops/ads-customers', cookie('rebecka@example.com'))).j;
    ck('Rebecka (Ads role) sees the same page data', rb.coverage.customers === 27 && rb.groups.campaign.length === v.groups.campaign.length);
    const q = await stats();
    const c1 = note(await cron(''));
    ck('the cron straight after: not skipped (jobs are live), nothing due, so it asks Kit and Circle for nothing and changes nothing', c1.status === 200 && c1.j.preview === false && c1.j.ok === true && c1.j.kit.rows === 0 && c1.j.circle.rows === 0 && c1.j.changed === 0 && /read recently/.test(c1.j.note) && (await stats()).requests.kit === q.requests.kit, c1.text.slice(0, 300));
    const c2 = note(await cron('?key=' + process.env.CRON_SECRET));
    ck('the cron by hand with the key works too', c2.status === 200 && c2.j.ok === true);
    const pre = note(await cron('?dry=1'));
    ck('the preview now says the sales were read recently, still asking nothing', pre.j.preview === true && pre.j.would.kit === false && /read recently/.test(pre.j.note));
    console.log('-- no person anywhere');
    for (const u of ['/ops/ads?view=customers', '/ops/ads', '/ops/today', '/ops/settings?view=connections']) note(await call('GET', u, DIR));
    const all = seen.join('\n');
    ck('no address, name or marker in any answer or page that was fetched', !PERSON.test(all), (all.match(PERSON) || [])[0]);
    ck('no 64-character identity key (or scrambled transaction id) in any answer or page', !HEX64.test(all), (all.match(HEX64) || [])[0]);
    ck('the secret itself is in no answer or page', !all.includes(process.env.OPS_SECRET));
    ck('the app’s log has no address, name, marker, identity key or secret', !PERSON.test(log('next.log')) && !HEX64.test(log('next.log')) && !log('next.log').includes(process.env.OPS_SECRET));
    ck('the Kit and Circle mock’s log (what the app sent them) holds no identity key or secret', !HEX64.test(log('mock.log')) && !log('mock.log').includes(process.env.OPS_SECRET));
    const kw = log('mock.log').split('\n').filter(l => /^(WROTE|ADDED|APPENDED|CIRCLE WRITE|CIRCLE DATA|KIT (DRAFT|TAG|DESC|REFUSED)|BLOCKED)/.test(l));
    ck('nothing was written to Kit, Circle or any sheet by any of it', kw.length === 0, kw[0]);
  }
  if (PHASE === 'ledger') {
    await txns({ values: sheet() });
    console.log('-- the sheet is the source: reading it (the button, then the daily job)');
    const run = note(await call('POST', '/api/ops/ads-customers', DIR, { action: 'run' }));
    ck('“Read the sales now”: answers JSON, reads the whole sheet in a few reads, and returns the page data from the sheet (45 customers)', run.status === 200 && run.j.ok === true && run.j.run.ledger.done === true && run.j.run.ledger.rows === ledgerWorld().length && run.j.view.mode === 'ledger' && run.j.view.exists === true && run.j.view.coverage.customers === 45, run.text.slice(0, 300));
    ck('Kit and Circle were not asked at all, though both have purchases to give', (await stats()).requests.kit === 0 && (await stats()).requests.circle === 0 && run.j.run.kit.rows === 0 && run.j.run.circle.rows === 0);
    const v = note(await call('GET', '/api/ops/ads-customers', DIR)).j;
    ck('the page data says the sales are read from the revenue sheet, 45 customers, sales back to 5 Mar 2025, nothing still being read', v.mode === 'ledger' && v.mode_text === 'Sales are read from your revenue sheet (Stripe and PayPal).' && v.coverage.customers === 45 && v.coverage.from === '2025-03-05' && v.coverage.importing === false);
    ck('there is a fourth grouping, by how they first bought, and the campaign grouping shows a blank campaign as "No campaign tag" (24)', v.groups.channel.length === 3 && v.groups.campaign.find(g => g.label === 'No campaign tag').customers === 24 && v.groups.medium.find(g => g.label === 'Before tracking').customers === 24);
    ck('groups of fewer than 5 customers have no numbers in the answer', v.groups.campaign.filter(g => g.suppressed).length === 3 && v.groups.campaign.filter(g => g.suppressed).every(g => Object.keys(g).sort().join() === 'key,label,suppressed,text'));
    const again = await call('POST', '/api/ops/ads-customers', DIR, { action: 'run' });
    ck('a second press inside a minute is refused with 429', again.status === 429 && again.j.wait > 0);
    console.log('-- Repeat buying');
    const rt = note(await call('GET', '/api/ops/ads-customers?section=retention', DIR)).j;
    ck('the Repeat buying answer: 45 customers, cohorts with the March 2025 one at 6 customers, four first products, the ladder and three statements', rt.exists === true && rt.customers === 45 && rt.cohorts.find(c => c.month === '2025-03').customers === 6 && rt.next.length === 4 && rt.ladder.length === 4 && rt.stands.list.length === 3, JSON.stringify(rt).slice(0, 300));
    ck('May 2025 (3 customers) carries no number, only "fewer than 5"', Object.keys(rt.cohorts.find(c => c.month === '2025-05')).sort().join() === 'label,month,suppressed,text');
    const rb = (await call('GET', '/api/ops/ads-customers?section=retention', cookie('rebecka@example.com'))).j;
    ck('Rebecka (Ads role) sees the same Repeat buying answer', rb.customers === 45 && rb.stands.list.length === 3);
    for (const [who, email] of everyone) ck(`${who}: the Repeat buying answer and the groups are both refused (403)`, (await call('GET', '/api/ops/ads-customers?section=retention', cookie(email))).status === 403 && (await call('GET', '/api/ops/ads-customers', cookie(email))).status === 403);
    const reads = (await txnStats()).reads.length, q = await stats();
    const c1 = note(await cron(''));
    ck('the cron straight after: nothing due, so it reads neither the sheet nor Kit nor Circle, and changes nothing', c1.status === 200 && c1.j.preview === false && c1.j.ok === true && c1.j.changed === 0 && c1.j.ledger.rows === 0 && c1.j.kit.rows === 0 && /Revenue sheet: read recently/.test(c1.j.note) && (await txnStats()).reads.length === reads && (await stats()).requests.kit === q.requests.kit, c1.text.slice(0, 300));
    const pre = note(await cron('?dry=1'));
    ck('the preview says Kit and Circle would not be asked, and asks nothing of anyone', pre.j.preview === true && pre.j.would.kit === false && pre.j.would.circle === false && /Kit and Circle would not be asked/.test(pre.j.note) && (await txnStats()).reads.length === reads);
    console.log('-- no person anywhere');
    for (const u of ['/ops/ads?view=customers', '/ops/ads', '/ops/today', '/ops/settings?view=connections']) note(await call('GET', u, DIR));
    const all = seen.join('\n'), MK = /marker|example\.invalid|cus_MARKER/i;
    ck('no address, Stripe customer id, notes, name or marker in any answer or page that was fetched', !MK.test(all) && !PERSON.test(all), (all.match(MK) || [])[0]);
    ck('no 64-character identity key (or scrambled transaction id) in any answer or page, and not the secret', !HEX64.test(all) && !all.includes(process.env.OPS_SECRET), (all.match(HEX64) || [])[0]);
    ck('the app’s log has no address, id, notes, name, marker, identity key or secret', !MK.test(log('next.log')) && !HEX64.test(log('next.log')) && !log('next.log').includes(process.env.OPS_SECRET));
    ck('the mock’s log (what the app sent) holds no identity key or secret, and nothing was written to any sheet, Kit or Circle', !HEX64.test(log('mock.log')) && !log('mock.log').includes(process.env.OPS_SECRET) && log('mock.log').split('\n').filter(l => /^(WROTE|ADDED|APPENDED|CIRCLE WRITE|CIRCLE DATA|KIT (DRAFT|TAG|DESC|REFUSED)|BLOCKED)/.test(l)).length === 0);
  }
  console.log(`${good} ok, ${bad} FAIL`);
  process.exit(bad ? 1 : 0);
})();
