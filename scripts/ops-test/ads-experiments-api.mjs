// Ads › Experiments, Findings and the Build 3 steps at API level (needs the app on :3100 started by ads-experiments.sh). node ads-experiments-api.mjs a | d | c
//   a  Meta key set, the safety switch ON at the Meta mock only (MOCK_ADS=live), the jobs live, a drafting key. Five campaigns are built THROUGH THE APP and the Meta mock gives every ad set a return of 2.4× (?roas=2.4):
//        S "Meditation Pass", S2 "Solstice Pass", S3 "Winter Pass" (strong Advantage+ campaigns), W "Weak Offer" (a targeting test that fills the Audience library), E "Cyber Weekend" and E2 "Autumn Weekend" (finished).
//        BY HAND: the mock's day D (1..7 days ago) spends (10 + 2·i + D mod 3) dollars on an ad set (i = its order made, mod 5) and returns 2.4×, so on days 1 to 3 an ad set spends 33 + 6i and returns 79.20 + 14.40i.
//        Real sales of 22 + 4i dollars a day on days 1 to 3 (66 + 12i, 83.33% of Meta's number) make every strong campaign's adjusted return 2.4 × 0.8333 = 2.0×, so each is a "widen" card whose original return is 2.0× and whose
//        experiment must reach 2.4×. Then: the build step (Recommend only, Off, On with Make on AUTO, the weekly limit, the kill switch), a person launching an automatically built draft, two experiments (planned, started by a
//        person's Launch, read on their date: one wins on 3.0× with plenty of real sales, one loses because real sales are a tenth of Meta's), and the findings. Meta must see NO write from anything automatic.
//   d  the safety switch OFF, no drafting key (MOCK_ADS=dry MOCK_NOKEY=1): nothing to propose, the hourly job says what it would do and writes nothing.
//   c  the database out of use (MOCK_DBFAIL=quota): a plain reason, nothing breaks.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PHASE = process.argv[2] || 'a', B = 'http://localhost:3100', MOCK = 'http://localhost:4555', META = 'http://localhost:4556';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const CRON = { Authorization: `Bearer ${process.env.CRON_SECRET || 'mock-cron-secret'}` };
let bad = 0, good = 0;
const ck = (n, c, x = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, c = DIR, body, headers = {}) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { Cookie: `ep_ops=${c}`, ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch {} return { status: r.status, j, text }; };
const get = (u, c) => call('GET', u, c), post = (b, c) => call('POST', '/api/ops/ads', c, b), sug = (b, c) => call('POST', '/api/ops/ads-suggestions', c, b), exp = (b, c) => call('POST', '/api/ops/ads-experiments', c, b), aut = (b, c) => call('POST', '/api/ops/ads-autonomy', c, b), launchPost = b => call('POST', '/api/ops/email/launches', DIR, b);
const cron = u => fetch(B + u, { headers: CRON }).then(async r => ({ status: r.status, j: await r.json().catch(() => ({})) }));
const meta = async (q = '') => (await fetch(`${META}/__log${q}`)).json(), writes = async () => (await meta()).requests.filter(r => r.write), mode = q => fetch(`${META}/__mode?${q}`);
const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const addD = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const T = nyToday();
const addCoursePage = () => fetch(`${MOCK}/v4/spreadsheets/mock-sheet/values/${encodeURIComponent("'Course Pages'!A1")}:append`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [['E034', 'kali-winter', 'SS', '', 'Kali Winter', 'Eight Wednesdays with the goddess who wears time as a garland.', 'Study the tradition with practice and live sessions every week.', '', '', 'For anyone drawn to the tradition.']] }) });
async function makeLaunch(name, dates, extra = {}) {
  const r = await launchPost({ action: 'create', confirm: true, name, kind: 'Enrollment', event_id: 'E034', playbook_id: 'PB-enrol', dates, landing_url: 'http://localhost:4555/site/lp/kali', audience: { include: [], exclude: [] }, make_drafts: false,
    steps: [['Doors open', dates.open || dates.event], ['One week left', addD(dates.open || dates.event, 6)], ['Last day', addD(dates.open || dates.event, 12)]].map(([step, date]) => ({ type: 'email', step, date, time: '09:00' })), ...extra });
  if (!r.j.id) console.log('launch create failed', r.status, JSON.stringify(r.j)); return r.j.id;
}
async function writeEmails(lid) {
  const items = (await get(`/api/ops/email/launches?id=${lid}`)).j.items.filter(i => i.lane === 'email').sort((a, b) => a.date.localeCompare(b.date));
  const texts = ['Eight Wednesdays with the goddess who wears time as a garland. Winter Term begins soon.', 'One week left to join the Kali seminar. Study the tradition with Tova Olsson and Nataraj, with practice and live sessions every week.', 'The last day to enrol is near. Doors close at midnight and the seminar begins the next morning.'];
  for (const [i, it] of items.entries()) await call('POST', '/api/ops/email/plan', DIR, { action: 'save', id: it.key, changes: { blocks: [{ type: 'text', text: texts[i] }] } });
}
const tree = async (id, q = '') => (await get(`/api/ops/ads?id=${id}${q}`)).j;
async function realCopy(cid) { const t = await tree(cid); for (const s of t.copysets.filter(x => x.is_placeholder)) await post({ action: 'editCopy', id: cid, copy_id: s.id, main_text: `Words for set ${s.position} about the seminar.`, headline: `Set ${s.position}` }); }
async function goLive(cid) { await realCopy(cid); const a = await post({ action: 'sendToMeta', id: cid, confirm: true }), b = await post({ action: 'start', id: cid, confirm: true }); return a.status === 200 && b.status === 200; }
async function campaignFor(name, dates, { structure, daily, live = true, goal = 'Purchase' }) {
  const lid = await makeLaunch(name, dates); await writeEmails(lid);
  const made = await post({ action: 'saveSwitch', launch_id: lid, on: true, goal, structure, daily_cents: daily }); const cid = made.j.campaign.id;
  if (live) ck(`${name}: sent and started`, await goLive(cid)); return { lid, cid };
}
const list = async (c = DIR) => (await get('/api/ops/ads-suggestions', c)).j;
const byId = (j, id) => (j.cards || []).find(c => c.id === id);
const png = () => fs.readFileSync(path.join(here, 'out/upload-test.png')).toString('base64');

const ex = async (c = DIR) => (await get('/api/ops/ads-experiments', c)).j;
const syncAt = (days, q = '') => cron(`/api/ops/ads-sync?now=${addD(T, days)}T16:00:00Z&force=1${q}`);
const view = async () => (await get('/api/ops/ads-autonomy?fresh=1')).j, stepOf = (v, id) => v.steps.find(s => s.id === id);
const setMake = m => fetch(`${MOCK}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Ad Agent'!B1")}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [[m]] }) });
const addSales = (tag, perDayCents, from = 1, to = 3) => { const ps = []; for (let k = from; k <= to; k++) ps.push(fetch(`${MOCK}/__sales?add=kit&utm=${encodeURIComponent(tag)}&count=1&cents=${perDayCents}&day=${addD(T, -k)}`)); return Promise.all(ps); };
const SECRETS = /mock-ads-token|mock-anthropic-key|\+?\d{3}[-. ]\d{3}[-. ]\d{4}/;

(async () => {
  await fetch(`${META}/__reset`); await fetch(`${MOCK}/__sales?reset=1`); await fetch(`${MOCK}/__why?mode=good`); await setMake('OFF');
  const rb = cookie('rebecka@example.com');

  console.log('-- who may use it');
  for (const [who, email, want] of [['director', null, 200], ['Rebecka (Ads role)', 'rebecka@example.com', 200], ['Floss', 'floss@example.com', 403], ['Irene', 'irene@example.com', 403], ['Ichha', 'ichha@example.com', 403], ['Carolyn', 'carolyn@example.com', 403], ['Stephanie', 'stephanie@example.com', 403], ['a teacher', 'abha@example.com', 403]]) {
    const c = email ? cookie(email) : DIR, pg = await get('/ops/ads?view=experiments', c);
    ck(`${who}: the API answers ${want}; the plan door says ${want === 200 ? 'please confirm (400)' : '403'}`, (await get('/api/ops/ads-experiments', c)).status === want && (await exp({ action: 'plan', id: 'exp:widen:cmp_x' }, c)).status === (want === 200 ? 400 : 403));
    ck(`${who}: the Experiments page ${want === 200 ? 'opens with its tab' : 'is not shown'}`, want === 200 ? pg.status === 200 && />Experiments</.test(pg.text) : pg.status !== 200);
    if (want === 403) ck(`${who}: read and cancel are shut too`, [(await exp({ action: 'read', kind: 'experiment', id: 'exp_x' }, c)).status, (await exp({ action: 'cancel', id: 'exp_x' }, c)).status].every(s => s === 403));
  }
  ck('an unknown experiment, kind or id is refused in words (404), and an unknown request (400)', (await exp({ action: 'plan', id: 'evil:../x', confirm: true })).status === 404 && (await exp({ action: 'read', kind: 'nope', id: 'exp_x' })).status === 404 && (await exp({ action: 'cancel', id: 'zzz' })).status === 404 && (await exp({ action: 'launch', id: 'exp_x' })).status === 400);

  if (PHASE === 'c') {
    const j = await ex();
    ck('database out: a 200 with a plain reason, no proposals, no crash', j.ok === false && j.db === false && /database|quota|storage|connect|limit/i.test(j.reason) && j.proposals.length === 0 && j.findings.length === 0, JSON.stringify(j).slice(0, 200));
    ck('the page opens', (await get('/ops/ads?view=experiments')).status === 200);
    ck('planning says it couldn’t, in plain words, and sends nothing to Meta', (await exp({ action: 'plan', id: 'exp:widen:cmp_x', confirm: true })).status >= 400 && (await writes()).length === 0);
    const s = await syncAt(0);
    ck('the hourly job does not fail the whole cron: it answers, and nothing reached Meta', s.status < 600 && (await writes()).length === 0, JSON.stringify(s.j).slice(0, 160));
    return finish();
  }
  if (PHASE === 'd') {
    const j = await ex();
    ck('nothing to propose with no campaign: the plain message and empty lists', j.ok && j.proposals.length === 0 && j.findings.length === 0 && /^Nothing to propose right now/.test(j.empty), JSON.stringify(j).slice(0, 160));
    const dry = await cron('/api/ops/ads-sync?dry=1');
    ck('the hourly job as a dry run says what it would do and writes nothing (the three new steps start as Recommend only)', dry.status === 200 && !!dry.j.autonomy && !dry.j.autonomy.error && (await writes()).length === 0, JSON.stringify(dry.j.autonomy));
    const a = await view();
    ck('the Autonomy page lists five steps; the three new ones are Recommend only, never change Meta, and nobody has changed them', a.steps.length === 5 && ['auto_relaunch', 'experiment_reading', 'suggestion_reading'].every(id => stepOf(a, id).state === 'recommend' && stepOf(a, id).has_scope === false && !stepOf(a, id).by));
    return finish();
  }

  console.log('-- nothing yet');
  { const j = await ex(); ck('no campaigns: no proposals, no findings, and the plain message', j.ok && j.proposals.length === 0 && j.findings.length === 0 && j.planned.length === 0 && j.running.length === 0 && /^Nothing to propose right now/.test(j.empty), JSON.stringify(j).slice(0, 200)); }

  await addCoursePage(); await mode('roas=2.4');
  const NEAR = { open: addD(T, 21), close: addD(T, 40), term: addD(T, 41) }, PAST = { open: addD(T, -40), close: addD(T, -12) }, SOON = { open: addD(T, 28), close: addD(T, 44), term: addD(T, 45) };
  console.log('-- the world: three strong Advantage+ campaigns, a weak test, two finished campaigns (order made = 0, 1-5, 6, 7, 8, 9)');
  const S = await campaignFor('Meditation Pass', SOON, { structure: 'advantage', daily: 4000 });
  const W = await campaignFor('Weak Offer', SOON, { structure: 'test', daily: 10000 });
  const E = await campaignFor('Cyber Weekend', PAST, { structure: 'advantage', daily: 4000 });
  const S2 = await campaignFor('Solstice Pass', SOON, { structure: 'advantage', daily: 4000 });
  const E2 = await campaignFor('Autumn Weekend', PAST, { structure: 'advantage', daily: 4000 });
  const S3 = await campaignFor('Winter Pass', SOON, { structure: 'advantage', daily: 4000 });
  ck('the results sync read the six campaigns', (await cron('/api/ops/ads-sync')).j.campaigns === 6);
  const tagOf = async c => (await tree(c.cid)).campaign.utm.utm_campaign;
  for (const [c, i] of [[S, 0], [E, 1], [S2, 2], [E2, 3], [S3, 4]]) await addSales(await tagOf(c), (22 + 4 * i) * 100);
  ck('the safety net read the real sales', (await cron('/api/ops/ads-watch')).status === 200);
  ck('the Audience library job filled the library from the weak campaign', (await cron('/api/ops/ads-audiences')).status === 200);
  const wide = (await get('/api/ops/ads-widen')).j.opportunities;
  ck('Room to widen lists the three strong campaigns, each at 2× once real sales are counted (2.4 × 66/79.2 and so on)', [S, S2, S3].every(c => wide.find(x => x.campaign_id === c.cid)?.adjusted_return === 2), JSON.stringify(wide.map(w => [w.offer, w.adjusted_return, w.spend_cents, w.purchases])));

  console.log('-- proposals');
  { const j = await ex();
    ck('three proposals, one for each strong campaign (the finished and the weak ones have none)', j.ok && j.proposals.map(p => p.id).sort().join() === [S, S2, S3].map(c => `exp:widen:${c.cid}`).sort().join(), JSON.stringify(j.proposals.map(p => p.id)));
    const p = j.proposals.find(x => x.id === `exp:widen:${S.cid}`), w = wide.find(x => x.campaign_id === S.cid);
    ck('Advantage+ means fresh words, not audiences; the original is the same 2× Room to widen shows, and 2.4× is the line to win (2 × 1.2)', p.kind === 'fresh_copy' && p.control.adjusted === w.adjusted_return && p.threshold === 2.4 && p.hypothesis === `A fresh draft of Meditation Pass (new words, the pictures that worked) will return at least 20% more than the campaign does now (2×, so 2.4× or better), judged on real sales where they can be matched.`, p.hypothesis);
    ck('it says where the evidence came from, links to it, and says what pressing the button does and when it is read', p.source_word === 'Our own results' && p.evidence.length >= 1 && p.evidence.every(l => /^\/ops\//.test(l.href)) && /unsent draft/.test(p.plan_text) && /14 days after it starts/.test(p.read_text) && /\$100 and made 5 purchases/.test(p.read_text));
    ck('the same list for Rebecka', (await ex(rb)).proposals.length === 3);
    ck('the three steps are Recommend only on the page, and nothing is planned, running or written down', Object.values(j.modes).every(m => m.state === 'recommend') && !j.planned.length && !j.running.length && !j.findings.length); }

  console.log('-- the build step: Recommend only never builds');
  const nCamp = async () => (await get('/api/ops/ads')).j.campaigns.length;
  const c0 = await nCamp(); await fetch(`${META}/__log?reset=1`);
  let s = await syncAt(0);
  ck('Recommend only: it looked, would have built two drafts (the two finished campaigns that qualify), built none', s.status === 200 && s.j.autonomy.relaunch.looked === true && s.j.autonomy.relaunch.would === 2 && s.j.autonomy.relaunch.built === 0, JSON.stringify(s.j.autonomy));
  let v = await view(), st = stepOf(v, 'auto_relaunch');
  ck('two “would have” entries, with the campaign’s own numbers in words, and no draft was made', st.today.would === 2 && st.track.simple === true && st.track.would === 2 && st.track.last.every(x => /would have built an unsent draft of/.test(x.text) && /returning 2×/.test(x.text)) && (await nCamp()) === c0, JSON.stringify(st.track.last.map(x => x.text)));
  ck('Meta saw no write at all', (await writes()).length === 0);
  s = await syncAt(0);
  ck('running it again the same day writes nothing new down', s.j.autonomy.relaunch.would === 0 && stepOf(await view(), 'auto_relaunch').today.would === 2);
  s = await cron(`/api/ops/ads-sync?now=${addD(T, 0)}T03:00:00Z`);
  ck('at 3 in the morning (New York) the daily look does not run, whatever the hour of the job', s.j.autonomy.relaunch.looked === false);
  await aut({ action: 'setState', step: 'auto_relaunch', state: 'off' }); s = await syncAt(1);
  ck('Off: it does not even look, and the other two steps carry on', s.j.autonomy.relaunch.looked === false && s.j.autonomy.skipped === undefined);
  await aut({ action: 'setState', step: 'auto_relaunch', state: 'recommend' });
  ck('turning it On without the confirmation is refused', (await aut({ action: 'setState', step: 'auto_relaunch', state: 'on' })).status === 400);
  ck('only directors can change it', (await aut({ action: 'setState', step: 'auto_relaunch', state: 'on', confirm: true }, rb)).status === 403);
  await aut({ action: 'setState', step: 'auto_relaunch', state: 'on', confirm: true });
  v = await view(); st = stepOf(v, 'auto_relaunch');
  ck('it is On with who and when; it has no “where it acts”; its limits are 2 drafts a week and 30 an hour', st.state === 'on' && st.effective === 'on' && !!st.by && st.has_scope === false && st.limits.max_builds_week === 2 && st.limits.max_changes_hour === 30 && st.limit_defs.length === 2);
  ck('a scope change is refused for it', (await aut({ action: 'setScope', step: 'auto_relaunch', scope: 'all_campaigns' })).status === 400);

  console.log('-- On, but Make’s Ad Agent is on AUTO: held, nothing built');
  await setMake('AUTO'); s = await syncAt(1);
  ck('both wanted drafts are held, none built, and it says why', s.j.autonomy.relaunch.built === 0 && s.j.autonomy.relaunch.held === 2 && (await nCamp()) === c0);
  ck('and the Ads people were told a limit held them back', (await get('/api/ops/ads-safety')).j.alerts.recent.some(a => /held back a draft/.test(a.title)));
  console.log('-- On, the weekly limit (set to 1), the kill switch');
  await setMake('OFF'); await aut({ action: 'saveLimits', step: 'auto_relaunch', values: { max_builds_week: 1 } });
  await aut({ action: 'kill', on: true }); s = await syncAt(2);
  ck('“Pause all automatic changes”: the On step acts as Recommend only, so nothing is built', s.j.autonomy.relaunch.built === 0 && (await nCamp()) === c0);
  await aut({ action: 'kill', on: false }); s = await syncAt(2);
  ck('On, Make OFF, kill switch off: one draft is built (and only one a run), unsent', s.j.autonomy.relaunch.built === 1 && (await nCamp()) === c0 + 1 && (await writes()).length === 0, JSON.stringify(s.j.autonomy.relaunch));
  s = await syncAt(3);
  ck('the weekly limit of 1 holds the second one, in words', s.j.autonomy.relaunch.built === 0 && s.j.autonomy.relaunch.held === 1 && (await nCamp()) === c0 + 1);
  await aut({ action: 'saveLimits', step: 'auto_relaunch', values: { max_builds_week: 2 } }); s = await syncAt(4);
  ck('with the limit at 2 the second is built on a later run, and there is nothing left to build', s.j.autonomy.relaunch.built === 1 && (await nCamp()) === c0 + 2 && (await syncAt(5)).j.autonomy.relaunch.built === 0);
  ck('Meta saw NO write from any of it', (await writes()).length === 0, JSON.stringify((await writes()).map(x => x.path)));

  console.log('-- the drafts wait for a person');
  const j2 = await list(), waiting = j2.cards.filter(c => c.status === 'built' && c.waiting);
  ck('both cards are “Waiting for approval”: built by Ops, unsent', waiting.length === 2 && waiting.every(c => c.auto && c.built_by === 'Ops (automatic)' && c.kind === 'relaunch'), JSON.stringify(j2.cards.map(c => [c.id, c.status, c.waiting])));
  const R = waiting.find(c => c.id === `relaunch:${E.cid}`), R2 = waiting.find(c => c.id === `relaunch:${E2.cid}`);
  const tR = await tree(R.draft_id, '&checks=1');
  ck('the draft is a draft: nothing sent to Meta, no Meta ids, fresh words written from the launch, its history says Ops built it automatically', tR.campaign.status === 'draft' && !tR.campaign.meta_campaign_id && tR.adsets.every(a => !a.meta_adset_id) && tR.copysets.every(x => !x.is_placeholder) && tR.campaign.meta_settings.suggestion.auto === true && tR.actions.some(a => /built automatically by Ops, waiting for a person/.test(a.detail)), JSON.stringify(tR.actions.map(a => a.detail)));
  ck('the alert for the Ads people is in the safety net’s log with a link to Suggestions, and no phone number or key', (await get('/api/ops/ads-safety')).j.alerts.recent.some(a => /waiting for your approval/.test(a.title)) && !SECRETS.test(JSON.stringify((await get('/api/ops/ads-safety')).j)));
  const pageR = (await get(`/ops/ads/${R.draft_id}`)).text;
  ck('Launch is still only a person’s button: the Launch API without a name in a cookie is refused', (await fetch(`${B}/api/ops/ads`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'launch', id: R.draft_id, confirm: true }) })).status >= 300);
  void pageR;
  await fetch(`${META}/__log?reset=1`);
  const ln = await post({ action: 'launch', id: R.draft_id, confirm: true }, rb), wsR = await writes();
  ck('Rebecka presses Launch: only now does Meta see writes (created paused, then turned on), and the card says who launched it', ln.status === 200 && ln.j.dryRun === false && wsR.length > 0 && wsR.some(x => x.body?.status === 'ACTIVE') && byId(await list(), `relaunch:${E.cid}`).status === 'launched' && !!byId(await list(), `relaunch:${E.cid}`).launched_by && byId(await list(), `relaunch:${E.cid}`).launched_by !== 'Ops (automatic)', JSON.stringify(ln.j));
  ck('the other draft is still waiting (nobody pressed Launch on it)', byId(await list(), `relaunch:${E2.cid}`).waiting === true && (await tree(R2.draft_id)).campaign.status === 'draft');

  console.log('-- plan the experiments (a person presses the button; the draft is unsent)');
  const planBefore = await nCamp();
  ck('planning without the confirm is refused', (await exp({ action: 'plan', id: `exp:widen:${S.cid}` })).status === 400);
  await fetch(`${META}/__log?reset=1`);
  const p1 = await exp({ action: 'plan', id: `exp:widen:${S.cid}`, confirm: true }, rb), p2 = await exp({ action: 'plan', id: `exp:widen:${S2.cid}`, confirm: true });
  ck('two experiments are planned: each made an unsent draft; Meta saw no write', p1.status === 200 && p2.status === 200 && /^exp_/.test(p1.j.id) && /^cmp_/.test(p1.j.draft_id) && (await nCamp()) === planBefore + 2 && (await writes()).length === 0, JSON.stringify([p1.j, p2.j]));
  ck('planning the same one again is refused in words', (await exp({ action: 'plan', id: `exp:widen:${S.cid}`, confirm: true })).status === 409);
  let j = await ex();
  ck('they are waiting to start (not running): the proposal list is down to Winter Pass', j.planned.length === 2 && j.running.length === 0 && j.proposals.map(p => p.id).join() === `exp:widen:${S3.cid}` && j.planned.every(e => e.draft_status === 'draft' && !e.approved_by), JSON.stringify(j.planned.map(e => [e.id, e.draft_status])));
  ck('nothing reads a planned experiment, whatever the date (a dry run pretending it is 40 days on)', (await cron(`/api/ops/ads-sync?dry=1&force=1&now=${addD(T, 40)}T16:00:00Z`)).j.autonomy.reads.experiments.due === 0);
  const D1 = p1.j.draft_id, D2 = p2.j.draft_id, tD1 = await tree(D1);
  ck('the draft is a fresh Advantage+ draft built from the campaign, and it remembers the suggestion it came from', tD1.campaign.status === 'draft' && tD1.campaign.meta_settings.suggestion.id === `widen:${S.cid}` && tD1.campaign.meta_settings.relaunched_from.id === S.cid);

  console.log('-- a person launches them: that is when each experiment starts, and who approved it');
  for (const id of [D1, D2]) await post({ action: 'update', id, changes: { start_date: addD(T, 3), end_date: addD(T, 20) } });   // a fresh draft of a running campaign has no next launch to take its dates from: the person sets them in the review
  const l1 = await post({ action: 'launch', id: D1, confirm: true }, rb), l2 = await post({ action: 'launch', id: D2, confirm: true });
  j = await ex();
  ck('both launched for real; both experiments are running with a read date 14 days on, approved by the person who pressed Launch (two different people)', l1.status === 200 && l2.status === 200 && j.running.length === 2 && j.planned.length === 0 && j.running.every(e => e.read_date === addD(T, 14) && !e.due && e.approved_by) && new Set(j.running.map(e => e.approved_by)).size === 2, JSON.stringify(j.running.map(e => [e.approved_by, e.read_date])));
  const e1 = j.running.find(e => e.draft_id === D1), e2 = j.running.find(e => e.draft_id === D2);
  ck('its history says the experiment started', (await tree(D1)).actions.some(a => a.kind === 'experiment_started') && (await tree(D1)).actions.some(a => a.kind === 'experiment_planned'));
  s = await syncAt(13);
  ck('the day before the read date the hourly job reads nothing', s.j.autonomy.reads.experiments.due === 0);
  const early = await exp({ action: 'read', kind: 'experiment', id: e1.id });
  ck('a person pressing “Read it now” too early is told “too early” and nothing is saved', early.status === 200 && early.j.done === false && early.j.verdict.label === 'too_early' && (await ex()).findings.filter(f => f.id === e1.id).length === 0, JSON.stringify(early.j));

  console.log('-- the results arrive: the new campaigns return 3× on Meta; real sales back one and not the other');
  const meta1 = (await tree(D1)).campaign.meta_campaign_id, meta2 = (await tree(D2)).campaign.meta_campaign_id, tagR = await tagOf({ cid: R.draft_id });
  await mode('roas=3');
  const order = (await (await fetch(`${META}/__state`)).json()).campaigns.map(c => c.id);
  await mode(`scale=${order.map(id => (id === meta1 || id === meta2 ? 3 : 1)).join(',')}`);
  await cron('/api/ops/ads-sync');
  await addSales(await tagOf({ cid: D1 }), 100000); await addSales(await tagOf({ cid: D2 }), 500); await addSales(tagR, 100000);
  await cron('/api/ops/ads-watch');
  const l1v = (await tree(D1)).live, l2v = (await tree(D2)).live;
  ck('by hand: each new campaign has Meta’s numbers (3× on every dollar), well over $100 spent', l1v.revenue_cents / l1v.spent_cents === 3 && l1v.spent_cents >= 10000 && l2v.spent_cents >= 10000 && l2v.revenue_cents / l2v.spent_cents === 3, JSON.stringify([l1v.spent_cents, l1v.revenue_cents, l2v.spent_cents, l2v.revenue_cents]));
  ck('the safety net’s reading says real sales back the first (more than Meta’s number) and only a tenth of the second', /3×/.test((l1v.real || []).join(' ')) && /real sales say 0\.\d+×/.test((l2v.real || []).join(' ')), JSON.stringify([l1v.real, l2v.real]));

  console.log('-- on the read date: Recommend only says what it would do');
  await fetch(`${META}/__log?reset=1`);
  s = await syncAt(15);
  ck('both experiments are due; the step is Recommend only: two would-haves, nothing concluded, no finding', s.j.autonomy.reads.experiments.due === 2 && s.j.autonomy.reads.experiments.would === 2 && s.j.autonomy.reads.experiments.concluded === 0, JSON.stringify(s.j.autonomy.reads));
  j = await ex(); const rec = stepOf(await view(), 'experiment_reading').track.last.map(x => x.text).join(' | ');
  ck('the page still lists both as running (the page’s own clock is today: it says when they are read), and no finding exists yet', j.running.length === 2 && j.findings.length === 0 && j.running.every(e => /It is read on/.test(e.now)), JSON.stringify(j.running.map(e => e.now)));
  ck('what Ops would have written is on the Autonomy page: one “It worked”, one “It did not work”, each with its numbers', /It worked\. The test returned 3× \(real sales counted\)/.test(rec) && /It did not work\. The test returned 0\.\d+× \(real sales counted\)/.test(rec), rec);
  ck('the launched relaunch is read too (its own would-have; the two experiments’ launches are not read twice)', s.j.autonomy.reads.suggestions.would === 1, JSON.stringify(s.j.autonomy.reads));

  console.log('-- On: Ops reads, writes the verdict and the findings itself');
  await aut({ action: 'setState', step: 'experiment_reading', state: 'on', confirm: true }); await aut({ action: 'setState', step: 'suggestion_reading', state: 'on', confirm: true });
  s = await syncAt(15);
  ck('both concluded by the hourly job; the launched relaunch was written up too', s.j.autonomy.reads.experiments.concluded === 2 && s.j.autonomy.reads.suggestions.written === 1, JSON.stringify(s.j.autonomy.reads));
  ck('and Meta saw NO write from reading', (await writes()).length === 0, JSON.stringify((await writes()).map(x => x.path)));
  j = await ex();
  const f1 = j.findings.find(f => f.id === e1.id), f2 = j.findings.find(f => f.id === e2.id), fs = j.findings.find(f => /^sug:/.test(f.id));
  ck('three findings: a win, a loss, and the launched suggestion', j.findings.length === 3 && f1.verdict === 'win' && f2.verdict === 'loss' && !!fs, JSON.stringify(j.findings.map(f => [f.id, f.verdict])));
  ck('the win: 3× against the original’s 2×, real sales counted, and the numbers are the page’s own (spent, return)', f1.numbers.find(n => n.unit === 'ratio' && /test’s return/.test(n.label)).value === 3 && f1.numbers.find(n => /original/.test(n.label)).value === 2 && f1.numbers.find(n => n.label === 'Spent').value === Math.round(l1v.spent_cents / 100) && /real sales counted/.test(f1.text), JSON.stringify(f1));
  const lossRet = f2.numbers.find(n => /test’s return/.test(n.label)).value;
  ck('the loss: Meta says 3× but real sales were a tenth of that, so it is judged far below the original’s 2× (the real-sales rule)', lossRet > 0 && lossRet < 1 && /real sales counted/.test(f2.text) && /did worse than the original/.test(f2.text), f2.text);
  ck('each finding says what was tried, why, when, who approved (the person who pressed Launch) and who read it (Ops)', [f1, f2].every(f => f.title && f.why && f.date === addD(T, 15) && f.approved_by && f.decided_by === 'Ops (automatic)') && f1.approved_by === e1.approved_by && f2.approved_by === e2.approved_by && f1.approved_by !== f2.approved_by);
  ck('the launched suggestion’s finding is approved by Rebecka (who pressed its Launch); it beat its 1.5× line on Meta’s 3×, but a relaunch shares its launch’s campaign tag so its real sales cannot be matched: NOT called a win, “could not tell”, and it says why', fs.kind === 'suggestion' && fs.verdict === 'inconclusive' && fs.basis === 'meta' && fs.approved_by === byId(await list(), `relaunch:${E.cid}`).launched_by && /never enough to call something a win/.test(fs.text) && fs.idea_keys[0] === 'relaunch|cyber weekend', JSON.stringify(fs));
  ck('the experiments are finished in the page, with their verdicts', j.running.length === 0 && j.concluded.length === 2 && j.concluded.some(c => c.verdict === 'win') && j.concluded.some(c => c.verdict === 'loss'));
  ck('a finished experiment cannot be read again', (await exp({ action: 'read', kind: 'experiment', id: e1.id })).status === 409 && (await exp({ action: 'cancel', id: e1.id })).status === 409);
  ck('the routine note for the Ads people is in the alert log, linking to Experiments', (await get('/api/ops/ads-safety')).j.alerts.recent.some(a => /wrote down 3 results|wrote down 2 results|wrote down 1 result/.test(a.title)));
  const ev = JSON.stringify((await get('/api/ops/ads-experiments')).j);
  const after = (await ex()).proposals, again = after.find(x => /Meditation Pass \(relaunch\)/.test(x.hypothesis)), c1 = byId(await list(), `widen:${D1}`);
  ck('the winning test campaign now qualifies to be widened itself: its new proposal carries our own win as a counted evidence line (the same idea, “fresh words for Meditation Pass”)', !!again && again.evidence.some(l => /We tested this ourselves on .* and it worked/.test(l.text) && l.href === '/ops/ads?view=experiments') && !!c1 && c1.lines.some(l => l.key === 'tested' && l.counts), JSON.stringify(after.map(x => x.hypothesis.slice(0, 60))));
  ck('the one that lost is not proposed again: Solstice Pass (relaunch) earned only a tenth of Meta’s number in real sales, so it does not qualify to be widened at all', !after.some(x => /Solstice Pass \(relaunch\)/.test(x.hypothesis)));
  ck('no key and no phone number on the page’s data', !SECRETS.test(ev));
  ck('the Suggestions page has no “held back” note: the idea that lost is already a draft that was launched', Array.isArray((await list()).held) && (await list()).held.length === 0, JSON.stringify((await list()).held));
  for (const id of ['auto_relaunch', 'experiment_reading', 'suggestion_reading']) await aut({ action: 'setState', step: id, state: 'recommend' });   // the browser flow starts from the starting state
  const appLog = (() => { try { return fs.readFileSync(path.join(here, 'out/next.log'), 'utf8'); } catch { return ''; } })();
  ck('no key in the app log', !/mock-ads-token|mock-anthropic-key/.test(appLog));
  return finish();
})();

function finish() { console.log(`\n${good} ok, ${bad} failed`); process.exit(bad ? 1 : 0); }
