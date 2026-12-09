// Ads › Autonomy, Build 2 (adoption) at API level, against the running app (:3100, started by ads-adopt.sh), the Meta mock's "outside" world (eight campaigns made in Meta, see ads-adopt.mjs),
// the mock Revenue & Metrics sheet (Make's Ad Agent tab and Agent Log) and the Kit mock (real sales). `source env.sh`, then:
//   node ads-adopt-api.mjs a   jobs live, the Meta switch ON at the mock only (MOCK_ADS=live): roles, the list, refusals, adopt all, modes, tags, the rule numbers, the hourly job and the morning job through
//                              their real cron routes (Recommend only = zero writes; On = exactly the expected ad sets), Reverse from the account page, scope, the Make comparison, no key or number anywhere
//   node ads-adopt-api.mjs c   the database out of use (quota): the pages say so, nothing can be changed, the cron changes nothing at Meta
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PHASE = process.argv[2] || 'a';
const B = 'http://localhost:3100', MT = 'http://localhost:4556', MK = 'http://localhost:4555';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0;
const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, c = DIR, body) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { Cookie: `ep_ops=${c}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const t = (await r.text()).replace(/<!-- -->/g, ''); let j = {}; try { j = JSON.parse(t); } catch {} return { status: r.status, j, text: t }; };
const get = (u, c) => call('GET', u, c), adopt = (b, c) => call('POST', '/api/ops/ads-adoption', c, b), auto = (b, c) => call('POST', '/api/ops/ads-autonomy', c, b), acct = (b, c) => call('POST', '/api/ops/ads-account', c, b);
const cron = u => fetch(B + u, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } }).then(async r => ({ status: r.status, j: await r.json().catch(() => ({})) }));
const meta = async (q = '') => (await fetch(`${MT}/__log${q}`)).json(), writes = async () => (await meta()).requests.filter(r => r.write);
const setMake = m => fetch(`${MK}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Ad Agent'!B1")}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [[m]] }) });
const PHONE = /\+\d[\d ()-]{8,}/;
const appLog = () => { try { return fs.readFileSync(path.join(here, 'out/next.log'), 'utf8'); } catch { return ''; } };
const rb = cookie('rebecka@example.com');
const nyDay = d => new Date(Date.now() + d * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const target = x => x.path.replace(/^\//, '');
const row = (j, id) => j.rows.find(r => r.id === id);
await fetch(`${MT}/__reset`); await fetch(`${MT}/__world?name=outside`);

if (PHASE === 'a') {
  console.log('-- who may see it, who may change it');
  for (const [who, email, want] of [['director', null, 200], ['Rebecka (Ads role)', 'rebecka@example.com', 200], ['Floss', 'floss@example.com', 403], ['Irene', 'irene@example.com', 403], ['Ichha', 'ichha@example.com', 403], ['Carolyn', 'carolyn@example.com', 403], ['Stephanie', 'stephanie@example.com', 403]]) {
    const c = email ? cookie(email) : DIR;
    ck(`${who}: the campaigns API answers ${want}`, (await get('/api/ops/ads-adoption', c)).status === want);
    ck(`${who}: the Make comparison answers ${want}`, (await get('/api/ops/ads-make', c)).status === want);
    ck(`${who}: the write door answers ${email === null ? 'a plain unknown request (400)' : '403'}`, (await adopt({ action: 'nope' }, c)).status === (email === null ? 400 : 403));
  }
  let g = (await get('/api/ops/ads-adoption')).j;
  ck('the Ads role can read but not change (and is told so in words)', (await get('/api/ops/ads-adoption', rb)).j.can_edit === false && /Only directors/.test((await adopt({ action: 'setMode', id: 'OC_SALES', mode: 'recommend' }, rb)).j.error) && g.can_edit === true);

  console.log('-- the list: every campaign in the account, none adopted');
  ck('eight campaigns, none adopted, goals worked out, traffic and awareness cannot be adopted', g.rows.length === 8 && g.summary.none === 8 && row(g, 'OC_SALES').goal === 'Purchase' && row(g, 'OC_LEADS').goal === 'Lead' && row(g, 'OC_TRAFFIC').adoptable === false && row(g, 'OC_AWARE').adoptable === false, JSON.stringify(g.summary));
  ck('with nothing adopted every step is limited to campaigns built in Ops', g.scopes.every(s => s.scope === 'ops_made'));
  ck('opening the page changed nothing in Meta', (await writes()).length === 0);

  console.log('-- adopting: refusals, confirm, defaults');
  const tr = await adopt({ action: 'setMode', id: 'OC_TRAFFIC', mode: 'recommend' });
  ck('a traffic campaign is refused with the plain reason (400), nothing saved', tr.status === 400 && /no automatic rules/.test(tr.j.error) && (await get('/api/ops/ads-adoption')).j.summary.none === 8);
  ck('a campaign that is not in the account is refused', (await adopt({ action: 'setMode', id: 'NOT_A_CAMPAIGN', mode: 'recommend' })).status === 400);
  ck('adopt all needs the confirmation', (await adopt({ action: 'adoptAll' })).status === 400 && (await get('/api/ops/ads-adoption')).j.summary.none === 8);
  const all = await adopt({ action: 'adoptAll', confirm: true });
  g = (await get('/api/ops/ads-adoption')).j;
  ck('adopt all: five running campaigns in Recommend only, two left out with reasons', all.status === 200 && all.j.adopted.length === 5 && all.j.skipped.length === 2 && g.summary.recommend === 5 && g.rows.filter(r => r.mode === 'recommend').every(r => r.by && r.rule.off_min_spend_cents === 4000), JSON.stringify(all.j));
  ck('the steps now reach adopted campaigns by themselves (the scope follows what is adopted)', (await get('/api/ops/ads-autonomy')).j.steps.every(s => s.scope === 'all_campaigns' && s.scope_set === false) && g.scopes.every(s => s.scope === 'all_campaigns'));
  const onNo = await adopt({ action: 'setMode', id: 'OC_SALES', mode: 'on' });
  ck('On needs the confirmation (400)', onNo.status === 400 && /needs your confirmation/.test(onNo.j.error));
  ck('the Ads role cannot adopt all', (await adopt({ action: 'adoptAll', confirm: true }, rb)).status === 403);

  console.log('-- tags and rule numbers');
  ck('a bad tag is refused; a good one is saved lower case', (await adopt({ action: 'saveTag', id: 'OC_SALES', tag: 'no spaces allowed' })).status === 400 && (await adopt({ action: 'saveTag', id: 'OC_SALES', tag: 'Cyber-Week-Test' })).j.tag === 'cyber-week-test');
  await adopt({ action: 'saveTag', id: 'OC_SHARED', tag: 'shared-test' }); await adopt({ action: 'saveTag', id: 'OC_LIFE', tag: 'life-test' }); await adopt({ action: 'saveTag', id: 'OC_LEADS', tag: 'leads-test' });   // a lead campaign's raise needs real quiz leads (ads-realleads.mjs)
  const rr = await adopt({ action: 'saveRule', id: 'OC_SALES', values: { off_min_spend: 40, raise_pct: 20 } });
  ck('unchanged numbers change nothing', rr.status === 200 && rr.j.changed.length === 0);
  ck('an absurd number is refused in words', /needs a number from/.test((await adopt({ action: 'saveRule', id: 'OC_SALES', values: { raise_pct: 500 } })).j.error));
  ck('rule numbers of a campaign that is not adopted can’t be changed', (await adopt({ action: 'saveRule', id: 'OC_TRAFFIC', values: { raise_pct: 10 } })).status === 400);

  console.log('-- the hourly job reads only the adopted campaigns; the page then says what Ops would do today');
  await fetch(`${MT}/__log?reset=1`);
  const sy = await cron('/api/ops/ads-sync');
  const ins = (await meta()).requests.filter(r => /insights$/.test(r.path) && r.query.level === 'adset');
  ck('the job answers, read the 5 adopted campaigns (30 days the first time), wrote nothing, asked nothing about traffic or awareness', sy.status === 200 && sy.j.adopted?.campaigns === 5 && (await writes()).length === 0 && ins.length === 5 && !JSON.stringify(await meta()).includes('OC_TRAFFIC'), JSON.stringify(sy.j.adopted));
  // real sales for the tagged campaigns agree with Meta's, so a raise is allowed
  await fetch(`${MK}/__sales?reset=1`);
  for (let d = 1; d <= 6; d++) for (const [tag, cents] of [['cyber-week-test', 9020], ['shared-test', 6000], ['life-test', 10000]]) await fetch(`${MK}/__sales?add=kit&utm=${tag}&count=1&cents=${cents}&day=${nyDay(-d)}`);
  await fetch(`${MK}/__leads?reset=1`); for (let d = 1; d <= 12; d++) await fetch(`${MK}/__leads?add=1&utm=leads-test&count=1000&day=${nyDay(-d)}`);   // more quiz leads than Meta reports: they back Meta's number
  await cron('/api/ops/ads-sync');
  g = (await get('/api/ops/ads-adoption')).j;
  ck('each adopted campaign says what it would do today, in words', row(g, 'OC_SALES').would.text === 'Would turn off 1 ad set, would raise 1 ad set' && row(g, 'OC_UNTAGGED').would.text === 'Would turn off 1 ad set' && row(g, 'OC_LEADS').would.text === 'Would turn off 1 ad set, would raise 1 ad set' && /^Would turn off 1 ad set/.test(row(g, 'OC_SHARED').would.text), JSON.stringify(g.rows.map(r => [r.id, r.would?.text])));
  ck('the untagged campaign says “Meta’s number only”; the tagged one gives Meta’s number and real sales', /Meta’s number only/.test(row(g, 'OC_UNTAGGED').adjusted.text) && /real sales say/.test(row(g, 'OC_SALES').adjusted.text), JSON.stringify(row(g, 'OC_SALES').adjusted));

  console.log('-- the Campaigns page marks each row');
  const ac = (await get('/api/ops/ads-account')).j;
  ck('each row carries its place: Recommend only, Not adopted', ac.rows.find(r => r.id === 'OC_SALES').under_ops === 'recommend' && ac.rows.find(r => r.id === 'OC_TRAFFIC').under_ops === 'none');

  console.log('-- the morning job in Recommend only: Meta sees ZERO writes, even with every lock open');
  await setMake('RECOMMEND ONLY');
  const rec = await cron('/api/ops/ads-rules');
  ck('the route answers; all 8 decisions are would-haves; nothing was written to Meta', rec.status === 200 && rec.j.would === 8 && rec.j.applied === 0 && (await writes()).length === 0 && rec.j.locks.open === true, JSON.stringify({ would: rec.j.would, applied: rec.j.applied }));
  ck('the page shows them in the track record’s would-have counts', (await get('/api/ops/ads-autonomy')).j.steps.reduce((n, s) => n + s.today.would, 0) === 8);

  console.log('-- On: only the campaigns that are On act');
  for (const id of ['OC_SALES', 'OC_SHARED', 'OC_LIFE', 'OC_LEADS']) ck(`${id} set On with the confirmation`, (await adopt({ action: 'setMode', id, mode: 'on', confirm: true })).status === 200);
  for (const step of ['pause_non_converters', 'scale_winners']) await auto({ action: 'setState', step, state: 'on', confirm: true });
  await setMake('AUTO'); await fetch(`${MT}/__log?reset=1`);
  const au = await cron('/api/ops/ads-rules');
  ck('Make on AUTO: Ops does not act (zero writes)', au.status === 200 && (await writes()).length === 0 && au.j.applied === 0 && au.j.locks.open === false);
  await setMake('RECOMMEND ONLY');
  await fetch(`${MT}/__log?reset=1`);
  const on = await cron('/api/ops/ads-rules');
  const w = await writes(), pauses = w.filter(x => x.body?.status === 'PAUSED').map(target).sort(), raises = w.filter(x => x.body?.daily_budget != null).map(x => `${target(x)}=${x.body.daily_budget}`).sort();
  ck('the four weak ad sets in campaigns that are On are paused, and nothing in the campaign that is only Recommend only', JSON.stringify(pauses) === JSON.stringify(['OD_DEAR', 'OH_TWO', 'OL_LOSE', 'OS_LOSE']), JSON.stringify(pauses));
  ck('the winning ad set, the shared campaign budget and the cheap sign-up set are raised by 20%', JSON.stringify(raises) === JSON.stringify(['OC_SHARED=7200', 'OD_CHEAP=3000', 'OS_WIN=6000']), JSON.stringify(raises));
  ck('the answer says 7 changes were made', on.j.applied === 7 && on.j.autonomy.tripped === false, JSON.stringify({ applied: on.j.applied }));
  ck('the morning’s changes are Important alerts, with no number or key', on.j.autonomy.alerts >= 1);

  console.log('-- Reverse from the Campaigns page');
  const ch = (await get('/api/ops/ads-account')).j.changes, revs = ch.filter(c => c.can_reverse);
  ck('the 7 changes are listed with a Reverse button, and the adoption steps are in the same history', revs.length === 7 && ch.some(c => /adopt/i.test(c.detail)));
  const one = revs.find(c => /turn|pause|off/i.test(c.detail) || true), rv = await acct({ action: 'reverse', action_id: one.id, confirm: true });
  ck('Reverse works through the write gate (and asks for the confirmation)', rv.status === 200 && /Reversed/.test(rv.j.message) && (await acct({ action: 'reverse', action_id: one.id })).status === 400);

  console.log('-- the scope switch');
  ck('a director can limit a step to campaigns built in Ops; the Ads role cannot', (await auto({ action: 'setScope', step: 'scale_winners', scope: 'ops_made' }, rb)).status === 403 && (await auto({ action: 'setScope', step: 'scale_winners', scope: 'ops_made' })).status === 200 && (await get('/api/ops/ads-autonomy')).j.steps[1].scope === 'ops_made' && (await get('/api/ops/ads-autonomy')).j.steps[1].scope_set === true);
  await auto({ action: 'setScope', step: 'scale_winners', scope: 'all_campaigns' });

  console.log('-- the Make comparison');
  const today = nyDay(0), ts = `${today} 6:30`, header = ['Log ID', 'Timestamp', 'Ad Set ID', 'Ad Set', 'Campaign', 'Action', 'Status Before', 'Status After', 'Budget Before (cents)', 'Budget After (cents)', 'Reason'];
  await fetch(`${MK}/__setrows`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tab: 'Agent Log', rows: [header,
    ['L-1', ts, 'OS_LOSE', 'Clearly losing', 'Cyber Week test', 'PAUSE', 'ACTIVE', 'PAUSED', '3000', '3000', 'Auto: ROAS 0.60x on $90 spend, 4 sales'],
    ['L-2', ts, 'OS_MID', 'In between', 'Cyber Week test', 'PAUSE', 'ACTIVE', 'PAUSED', '2000', '2000', 'Auto: ROAS 1.35x on $60 spend, 4 sales']] }) });
  const cmp = (await get('/api/ops/ads-make?fresh=1')).j;
  ck('Make’s mode, the log, and the counts: OS_LOSE agrees, OS_MID is Make only, the rest are Ops only', cmp.mode === 'RECOMMEND ONLY' && cmp.log.ok && cmp.result.counts.agree === 1 && cmp.result.counts.make_only === 1 && cmp.result.counts.ops_only >= 4 && cmp.result.differences.some(d => d.adset_id === 'OS_MID' && /Make pauses below 1\.5×, Ops below 1\.2×/.test(d.why)), JSON.stringify(cmp.result?.counts));
  await fetch(`${MK}/__tab?name=Agent%20Log&gone=1`);
  const un = (await get('/api/ops/ads-make?fresh=1')).j;
  ck('with the Agent Log unreadable it says so plainly and still gives Make’s mode', un.log.ok === false && /couldn’t read the Agent Log/.test(un.log.note) && un.mode === 'RECOMMEND ONLY' && un.result === null);
  await fetch(`${MK}/__tab?name=Agent%20Log&gone=0`);

  console.log('-- nothing secret anywhere');
  const every = JSON.stringify((await get('/api/ops/ads-adoption')).j) + JSON.stringify((await get('/api/ops/ads-make?fresh=1')).j) + JSON.stringify((await get('/api/ops/ads-autonomy?fresh=1')).j) + (await get('/ops/ads?view=autonomy')).text + appLog();
  ck('no phone number, key or token in any answer, page or the app’s log', !PHONE.test(every) && !/mock-ads-token|mock-twilio-token|mock-cron-secret/.test(every), (every.match(PHONE) || [])[0]);
}

if (PHASE === 'c') {
  console.log('-- the database is out of use');
  const g = await get('/api/ops/ads-adoption');
  ck('the campaigns API says so plainly, with no rows to change', g.status === 200 && g.j.db === false && /limit was reached|quota/i.test(g.j.dbReason) && !g.j.rows);
  const p = await adopt({ action: 'adoptAll', confirm: true });
  ck('a change fails loudly (502) and says the database can’t be used', p.status === 502 && /database|Meta/.test(p.j.error));
  const m = await get('/api/ops/ads-make');
  ck('the Make comparison says so too, and can’t say what Ops would have done', m.status === 200 && m.j.db === false);
  await fetch(`${MT}/__log?reset=1`); await setMake('RECOMMEND ONLY');
  const r = await cron('/api/ops/ads-rules'), s = await cron('/api/ops/ads-sync');
  ck('the morning job answers with the outage path and changes nothing at Meta; nothing automatic', r.status === 200 && r.j.db === false && (await writes()).length === 0, JSON.stringify(r.j).slice(0, 200));
  ck('the hourly job does not fail either, and writes nothing', s.status !== 502 && (await writes()).length === 0);
  ck('no phone number or key in the app’s log', !PHONE.test(appLog()) && !/mock-ads-token/.test(appLog()));
}
console.log(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);
