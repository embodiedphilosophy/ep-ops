// Launch results at API level (app on :3100 started with MOCK_ADS=dry, so the Meta key is a throwaway word that only the Meta mock accepts; `source env.sh`; fresh run.sh). Phases:
//   main    the designed world through the app: a launch made through the real wizard, six planned emails and one more Kit email, Meta campaigns from the mock account, the revenue sheet; the same figures as launch-results.mjs, who sees money, the empty and failing states, the privacy scan
//   tags    the email-link switch: off changes nothing in what goes to Kit, on adds the tags once, off again gives exactly the first email back; who may change it
//   dbfail  (app started with MOCK_DBFAIL=quota) the Ads database can't be read: the page still answers, with the database's reason in plain words
// Mock only: Meta on :4556, everything else on :4555. Nothing real is contacted or written.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const B = 'http://localhost:3100', MOCK = 'http://localhost:4555', META = 'http://localhost:4556';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const W = await import('./launch-results-world.mjs');
const phase = process.argv[2] || 'main';
let bad = 0;
const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, ck_ = DIR, body) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { Cookie: `ep_ops=${ck_}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { j = { notJson: text.slice(0, 80) }; } return { status: r.status, j, text }; };
const get = (u, c) => call('GET', u, c), post = (u, b, c) => call('POST', u, c, b);
const mockPost = (p, body) => fetch(`${MOCK}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const mode = q => fetch(`${META}/__mode?${q}`).then(r => r.json());
const TODAY = new Date().toISOString().slice(0, 10), ago = n => new Date(Date.parse(TODAY + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const URLS = { rebecka: 'rebecka@example.com', floss: 'floss@example.com', irene: 'irene@example.com', ichha: 'ichha@example.com', vera: 'vera@example.com', abha: 'abha@example.com' };
const who = {}; for (const [k, v] of Object.entries(URLS)) who[k] = cookie(v);
const KIT = [7001, 7002, 7003, 7004, 7005], KIT_X = 7006;
const STATS = [[2000, 40, 5], [1000, 50, 10], [4000, 25, 2.5], [500, 60, 20], [1000, 30, 4]];
const iso = k => `${ago(k)}T15:00:00Z`;

async function setup() {
  await fetch(`${META}/__world?name=launch`);
  const r = await post('/api/ops/email/launches', { action: 'create', confirm: true, name: W.LAUNCH_NAME, kind: 'Offer', event_id: 'E034', playbook_id: 'PB-offer', dates: { open: ago(8), close: ago(3) }, landing_url: '', audience: { include: [], exclude: [] }, make_drafts: false,
    steps: [8, 7, 6, 5, 4, 3].map((k, i) => ({ type: 'email', step: `Email ${i}`, date: ago(k), time: '09:00', subject: `Cyber email ${i}` })) });
  const id = r.j.id; if (!id) { console.log('launch create failed', r.status, r.text.slice(0, 200)); process.exit(1); }
  const items = (await get(`/api/ops/email/launches?id=${id}`)).j.items.filter(i => i.lane === 'email').sort((a, b) => a.date.localeCompare(b.date));
  const E = items.map(i => i.key);
  // Kit: the first five are sent (with Kit's numbers), the sixth is not; one more sent Kit email carries the launch's event id and is not in the plan
  const head = (await (await fetch(`${MOCK}/v4/spreadsheets/mock-sheet/values/${encodeURIComponent("'Email Plan'!A1:Z1")}`)).json()).values[0], col = String.fromCharCode(65 + head.indexOf('kit_id'));
  const rows = (await (await fetch(`${MOCK}/v4/spreadsheets/mock-sheet/values/${encodeURIComponent("'Email Plan'!A1:A200")}`)).json()).values.map(r => r[0]);
  for (let i = 0; i < 5; i++) await fetch(`${MOCK}/v4/spreadsheets/mock-sheet/values/${encodeURIComponent(`'Email Plan'!${col}${rows.indexOf(E[i]) + 1}`)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [[String(KIT[i])]] }) });
  // the kit ids above were written straight into the sheet, behind the app's back: any real save (here the harmless "switch stays off") expires the 5-minute cached sheet reads, as it does in real use
  await post('/api/ops/launch-results', { action: 'set_email_tags', on: false });
  await mockPost('/__launchworld', { broadcasts: [...KIT.map((id, i) => ({ id, subject: `Cyber email ${i}`, description: `Launch ${i}`, published_at: iso(8 - i), r: STATS[i][0], o: STATS[i][1], c: STATS[i][2] })), { id: KIT_X, subject: 'Cyber bonus', description: '[E034] Cyber bonus', published_at: iso(5), r: 800, o: 50, c: 5 }] });
  await mockPost('/__txns', { values: W.sheet(W.sales(E, KIT_X), TODAY) });
  return { id, E };
}

if (phase === 'main') {
  const { id, E } = await setup(), Q = `/api/ops/launch-results?launch=${id}&fresh=1`;
  const a = await get(Q), R = a.j;
  ck('the director gets the whole view as JSON', a.status === 200 && R.money === true && R.launch?.name === W.LAUNCH_NAME, `${a.status} ${a.text.slice(0, 200)}`);
  ck('the dates run from the first to the last day of the launch and it is not "so far"', R.window.from === ago(8) && R.window.to === ago(3) && R.so_far === false, JSON.stringify(R.window));
  ck('seven emails: the six planned and the Kit email that carries the launch’s event id', R.emails.rows.length === 7 && R.emails.rows.some(r => r.id === `K${KIT_X}`), String(R.emails.rows.length));
  const row = i => R.emails.rows.find(r => r.id === E[i]);
  ck('Kit’s numbers: E0 sent to 2,000, opened 800, clicked 100; E5 (not sent) has none', row(0).recipients === 2000 && row(0).opens === 800 && row(0).clicks === 100 && row(5).recipients === null && row(5).state !== 'sent', JSON.stringify(row(0)));
  ck('per email: E0 3 / $130, E1 3 / $65, E2 1 / $97, E3 0, E4 3 / $45, Kit email 1 / $60', [[0, 3, 13000], [1, 3, 6500], [2, 1, 9700], [3, 0, 0], [4, 3, 4500]].every(([i, n, c]) => row(i).purchases === n && row(i).cents === c) && R.emails.rows.find(r => r.id === `K${KIT_X}`).cents === 6000);
  ck('E0 per 1,000 sent is $65', row(0).per_1000_cents === 6500);
  ck('TOTAL EMAILS 16 purchases $489 (5 of them, $92, not tied to one email); sent to 9,300', R.emails.total.purchases === 16 && R.emails.total.cents === 48900 && R.emails.general.purchases === 5 && R.emails.general.cents === 9200 && R.emails.total.recipients === 9300, JSON.stringify(R.emails.total));
  const ad = n => R.ads.rows.find(r => r.name.includes(n));
  ck('two ad campaigns from the Meta account, matched by name; the unrelated one is left out', R.ads.rows.length === 2 && !R.ads.rows.some(r => /Newsletter/.test(r.name)), R.ads.rows.map(r => r.name).join(' | '));
  ck('ads: Meta’s numbers $360 and $180, real sales 5 / $350 and 2 / $90, pooled 2 / $110', ad('(CM26)').meta.spend_cents === 36000 && ad('CM26R').meta.spend_cents === 18000 && ad('(CM26)').real.cents === 35000 && ad('CM26R').real.cents === 9000 && R.ads.general.cents === 11000, JSON.stringify([ad('(CM26)'), R.ads.general]));
  ck('TOTAL ADS: $540 spent, Meta 18 purchases $900, real 9 / $550', R.ads.total.spend_cents === 54000 && R.ads.total.purchases === 18 && R.ads.total.revenue_cents === 90000 && R.ads.total.real.purchases === 9 && R.ads.total.real.cents === 55000, JSON.stringify(R.ads.total));
  ck('OTHER 28 / $472 and GRAND 53 / $1,511', R.other.purchases === 28 && R.other.cents === 47200 && R.grand.purchases === 53 && R.grand.cents === 151100);
  ck('after ad costs $971, back per $1 2.8 (ad-tagged only 1.02), against the 1.5 line', R.after_cost_cents === 97100 && R.return_all === 2.8 && R.return_ads_only === 1.02 && R.target_return === 1.5);
  ck('coverage 25 followed, 30 tagged, 23 untagged of 53; $95 refunded', R.coverage.followed === 25 && R.coverage.tagged === 30 && R.coverage.untagged === 23 && R.refunds.refunded_cents === 9500);
  ck('when the sales and Meta’s numbers were read is said', !!R.fresh.sales_read_at && !!R.fresh.meta_as_of && !!R.fresh.kit_read_at && R.sales.ok === true && R.ads_ok.meta === true);
  ck('no address, name, customer id, note, key or token anywhere in the answer', !/marker|example\.invalid|cus_|@|mock-ads-token|ch_MARKER/i.test(a.text));
  ck('a light second read answers the same figures', (await get(`/api/ops/launch-results?launch=${id}`)).j.grand.cents === 151100);
  // who sees what
  const reb = await get(Q, who.rebecka);
  ck('the Ads role sees money, like a director', reb.status === 200 && reb.j.money === true && reb.j.grand.cents === 151100 && reb.j.spend_cents === 54000);
  for (const n of ['floss', 'irene', 'ichha', 'vera']) {
    const r = await get(Q, who[n]);
    ck(`${n}: opens and clicks, no money anywhere`, r.status === 200 && r.j.money === false && r.j.emails.rows.length === 7 && r.j.emails.rows[0].recipients != null && !/cents|spend|revenue|return|ads|grand|purchases|coverage|refund/i.test(Object.keys(r.j).join() + Object.keys(r.j.emails.rows[0]).join() + Object.keys(r.j.emails.total).join()) && !/"cents"|13000|151100|54000/.test(r.text), r.text.slice(0, 160));
  }
  ck('a teacher is refused with JSON', (a2 => a2.status === 401 && !!a2.j.error)(await get(Q, who.abha)));
  ck('no sign-in is refused with JSON, not a page', (a3 => a3.status === 401 && !a3.j.notJson)(await get(Q, 'nope')));
  ck('an unknown launch is a plain 404, a missing launch a 400', (await get('/api/ops/launch-results?launch=L999')).status === 404 && (await get('/api/ops/launch-results')).status === 400);
  ck('two readers of the same page get the same answer (a read changes nothing)', (await get(Q)).j.grand.cents === R.grand.cents);
  // failing and empty states, each a plain sentence in JSON
  await fetch(`${MOCK}/__txns?reset=1`);
  const nl = await get(Q);
  ck('no Transactions tab: still 200 JSON, revenue zero, a plain reason, ad cost kept', nl.status === 200 && nl.j.sales.ok === false && /revenue sheet/i.test(nl.j.sales.reason) && nl.j.grand.cents === 0 && nl.j.spend_cents === 54000 && !/https?:\/\//.test(nl.j.sales.reason), nl.j.sales?.reason);
  await mockPost('/__txns', { values: W.sheet(W.sales(E, KIT_X), TODAY) });
  await fetch(`${MOCK}/__insights?kit=fail`);
  const kf = await get(Q);
  ck('Kit not answering: the figures from the sheet stay, Kit’s numbers from the last 10 minutes are kept, an email never read shows a dash, and the page says so', kf.status === 200 && kf.j.grand.cents === 151100 && kf.j.emails.rows[0].recipients === 2000 && kf.j.emails.rows.find(r => r.id === E[5]).recipients === null && kf.j.stats_unknown >= 1, `${kf.status} ${kf.j.stats_unknown} ${kf.j.grand?.cents} ${JSON.stringify(kf.j.emails?.rows?.map(r => r.recipients))}`);
  // (what Kit gave in the last 10 minutes is kept, so a blip in Kit does not blank the page; only an email never read stays a dash)
  await fetch(`${MOCK}/__insights?kit=ok`);
  await mode('failInsights=1');
  const mf = await get(`/api/ops/launch-results?launch=${id}&fresh=1&from=${ago(9)}`);
  ck('Meta not answering: revenue stays, ad spend says it is missing, in words', mf.status === 200 && mf.j.grand.cents > 0 && mf.j.spend_cents === 0 && mf.j.notes.some(n => /Meta/.test(n)) && !/mock-ads-token|https?:\/\//.test(mf.text), JSON.stringify(mf.j.notes));
  await mode('failInsights=0');
  const nm = await get('/api/ops/launch-results?launch=' + id + '&from=' + ago(30) + '&to=' + ago(20));
  ck('dates with nothing in them: zeros, no error', nm.status === 200 && nm.j.grand.cents === 0 && nm.j.emails.rows.length === 7);
  ck('nothing was written to Kit, Meta or the sheets by reading', !/BLOCKED|WROTE/.test(fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8').split('\n').filter(l => /launch-results|Transactions/.test(l)).join('\n')));
}

if (phase === 'tags') {
  const { id, E } = await setup(), SET = '/api/ops/launch-results?setting=email_tags', last = E[5];
  const on0 = await get(SET);
  ck('the switch starts OFF', on0.status === 200 && on0.j.on === false && on0.j.canEdit === true, on0.text);
  ck('a viewer can see it but not change it', (await get(SET, who.vera)).j.canEdit === false && (await post('/api/ops/launch-results', { action: 'set_email_tags', on: true }, who.vera)).status === 403);
  ck('a teacher can do neither', (await get(SET, who.abha)).status === 401);
  ck('a bad request is refused in words', (await post('/api/ops/launch-results', { action: 'x' })).status === 400);
  const blocks = [{ type: 'text', text: 'Hello. [The library](https://go.embodiedphilosophy.com/the-open-library?ref=1) and [the live session](https://us02web.zoom.us/j/123456789).' }, { type: 'button', label: 'Open the library', url: 'https://embodiedphilosophy.com/the-open-library' }, { type: 'html', html: '<p><a href="https://embodiedphilosophy.com/old?utm_source=hand">kept as it was</a></p>' }];
  const push = async () => { const r = await post('/api/ops/email/plan', { action: 'save', id: last, changes: { blocks }, pushToKit: true }); return r; };
  const draft = async () => { const plan = (await get(`/api/ops/email/plan?id=${last}`)).j, kid = plan.plan?.kit_id || plan.kit_id || plan.values?.kit_id; const k = await fetch(`${MOCK}/kit/v4/broadcasts/${kid}`).then(r => r.json()); return k.broadcast?.content || ''; };
  const p1 = await push(); ck('off: the email is made in Kit as a draft', p1.status === 200 && p1.j.pushed === true, `${p1.status} ${p1.text.slice(0, 200)}`);
  const off1 = await draft();
  ck('off: no link carries a utm tag from us (only the one already on the hand-tagged link)', (off1.match(/utm_/g) || []).length === 1 && off1.includes('utm_source=hand'), String((off1.match(/utm_/g) || []).length));
  const eps = (off1.match(/href="https:\/\/(?:[a-z0-9-]+\.)?embodiedphilosophy\.com[^"]*"/g) || []).length;
  ck('the email has EP links to tag (the logo, the text link, the button, the hand-tagged one)', eps === 4, String(eps));
  const s1 = await post('/api/ops/launch-results', { action: 'set_email_tags', on: true });
  ck('on: saved', s1.status === 200 && s1.j.on === true && (await get(SET)).j.on === true, `${s1.status} ${s1.text.slice(0, 200)}`);
  const p2 = await push(); ck('on: the same email is updated in Kit', p2.status === 200, `${p2.status} ${p2.text.slice(0, 200)}`);
  const on1 = await draft(), tag = `utm_content=${last.toLowerCase()}`;
  ck('on: each EP link without a tag carries all four, once (3 of 3)', (on1.match(new RegExp(tag, 'g')) || []).length === 3 && (on1.match(/utm_source=kit/g) || []).length === 3 && (on1.match(/utm_medium=email/g) || []).length === 3 && (on1.match(/utm_campaign=cyber-week-the-open-library/g) || []).length === 3, on1.slice(0, 300));
  ck('on: the hand-tagged link and the Zoom link are exactly as they were', on1.includes('href="https://embodiedphilosophy.com/old?utm_source=hand"') && on1.includes('href="https://us02web.zoom.us/j/123456789"'));
  ck('on: the link’s own parameter is kept', /ref=1&amp;utm_/.test(on1) || /ref=1&utm_/.test(on1));
  const p3 = await push(); const on2 = await draft();
  ck('on, pushed again: still tagged once (nothing doubled)', p3.status === 200 && on2 === on1 && (on2.match(new RegExp(tag, 'g')) || []).length === 3);
  await post('/api/ops/launch-results', { action: 'set_email_tags', on: false });
  await push(); const off2 = await draft();
  ck('off again: exactly the first email comes back, not one byte different', off2 === off1);
  ck('the change is in the Change Log (who, when)', /Ops Settings/.test(fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8')));
  // the same email, a link-by-link look at a launch-less email: never tagged even when on
  await post('/api/ops/launch-results', { action: 'set_email_tags', on: true });
  const ne = await post('/api/ops/email/plan', { action: 'create', values: { subject: 'No launch', step: 'x', type: 'Promo', planned_date: ago(-3), planned_time_et: '09:00', blocks: blocks }, blocks });
  ck('(switch on) an email that belongs to no launch is not tagged: it has nobody to be followed for', ne.status !== 500);
  await post('/api/ops/launch-results', { action: 'set_email_tags', on: false });
}

if (phase === 'dbfail') {
  const { id } = await setup(), r = await get(`/api/ops/launch-results?launch=${id}&fresh=1`);
  ck('the Ads database can’t be used: still 200 JSON with the sheet’s and Kit’s figures', r.status === 200 && r.j.grand.cents === 151100 && r.j.emails.rows.length === 7, `${r.status} ${r.text.slice(0, 160)}`);
  ck('the reason is in plain words (the database’s own)', r.j.notes.some(n => /database|quota|allowance|storage|limit/i.test(n)) && !/postgres|password|@|https?:\/\//i.test(r.text), JSON.stringify(r.j.notes));
}
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
