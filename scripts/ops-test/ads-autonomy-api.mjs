// Ads › Autonomy at API level, against the running app (:3100, started by ads-autonomy.sh) with the Meta mock, the mock Revenue & Metrics sheet (Make's Ad Agent Mode) and the mail recorder.
// `source env.sh`, then:   node ads-autonomy-api.mjs a   the jobs live and the Meta switch ON (at the mock only): roles, defaults, state changes and the confirm, limits, the kill switch,
//                                                      each lock lamp, the morning-rules gate through the real cron route (Recommend only = zero writes; On = acts; kill switch = zero writes), no number or key anywhere
//                          node ads-autonomy-api.mjs b   the jobs paused and the Meta switch off: both lamps closed
//                          node ads-autonomy-api.mjs c   the database out of use (quota): the page says so, nothing can be changed, and the cron changes nothing in Meta (the fallback email only)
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
const get = (u, c) => call('GET', u, c), post = (b, c) => call('POST', '/api/ops/ads-autonomy', c, b);
const cron = u => fetch(B + u, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } }).then(async r => ({ status: r.status, j: await r.json().catch(() => ({})) }));
const meta = async (q = '') => (await fetch(`${MT}/__log${q}`)).json(), writes = async () => (await meta()).requests.filter(r => r.write);
const setMake = m => fetch(`${MK}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Ad Agent'!B1")}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [[m]] }) });
const mails = async () => (await fetch(`${MK}/resend/__log`)).json();
const PHONE = /\+\d[\d ()-]{8,}/;
const appLog = () => { try { return fs.readFileSync(path.join(here, 'out/next.log'), 'utf8'); } catch { return ''; } };
const rb = cookie('rebecka@example.com');
const lamp = (j, id) => j.lamps.find(l => l.id === id);
await fetch(`${MT}/__reset`);

if (PHASE === 'a') {
  console.log('-- who may see it, who may change it');
  for (const [who, email, want] of [['director', null, 200], ['Rebecka (Ads role)', 'rebecka@example.com', 200], ['Floss', 'floss@example.com', 403], ['Irene', 'irene@example.com', 403], ['Ichha', 'ichha@example.com', 403], ['Carolyn', 'carolyn@example.com', 403], ['Stephanie', 'stephanie@example.com', 403]]) {
    const c = email ? cookie(email) : DIR;
    ck(`${who}: the API answers ${want}`, (await get('/api/ops/ads-autonomy', c)).status === want);
    const pg = await get('/ops/ads?view=autonomy', c);
    ck(`${who}: Settings › Detailed controls ${want === 200 ? "opens" : "is not shown"}`, want === 200 ? pg.status === 200 && /Detailed controls/.test(pg.text) : pg.status !== 200);
    ck(`${who}: the write door answers ${email === null ? 'a plain unknown request (400)' : '403'}`, (await post({ action: 'nope' }, c)).status === (email === null ? 400 : 403));
  }
  ck('the Ads role sees the page but is told plainly that only directors can change it', (await get('/api/ops/ads-autonomy', rb)).j.can_edit === false && /Only directors/.test((await post({ action: 'setState', step: 'scale_winners', state: 'off' }, rb)).j.error));

  console.log('-- defaults');
  let v = (await get('/api/ops/ads-autonomy?fresh=1')).j;
  ck('five steps (the two rule steps, then the three of Build 3), all Recommend only, scope ops_made, nobody changed them', v.steps.map(s => s.id).join() === 'pause_non_converters,scale_winners,auto_relaunch,experiment_reading,suggestion_reading' && v.steps.every(s => s.state === 'recommend' && s.effective === 'recommend' && s.scope === 'ops_made' && !s.by));
  ck('kill switch off, no history, three lamps', v.kill.on === false && v.history.length === 0 && v.lamps.length === 3 && v.can_edit === true);
  ck('limits as documented: 5 pauses a day, 20% budget a day, 30 an hour', v.steps[0].limits.max_pauses_day === 5 && v.steps[0].limits.max_changes_hour === 30 && v.steps[1].limits.max_raise_pct_day === 20 && v.steps[1].limits.max_changes_hour === 30);
  ck('with no decisions yet the track record has nothing and is “not enough yet”', v.steps.every(s => s.track.n === 0 && s.track.enough === false && s.track.last.length === 0));
  ck('the three Build 3 steps never change Meta: no scope to choose, no scope text, and “the three locks” do not apply to them', v.steps.slice(2).every(s => s.has_scope === false && s.scope_text === '' && !!s.means && !!s.on_text) && v.steps.slice(0, 2).every(s => s.has_scope === true));
  ck('opening the page changed nothing in Meta', (await writes()).length === 0);

  console.log('-- the three lamps');
  await setMake('AUTO'); v = (await get('/api/ops/ads-autonomy?fresh=1')).j;
  ck('Make’s Ad Agent on AUTO: closed, and it says “Make’s Ad Agent is on AUTO: Ops will not act.”', lamp(v, 'make_agent').open === false && lamp(v, 'make_agent').text === 'Make’s Ad Agent is on AUTO: Ops will not act.' && v.locks_open === false);
  ck('the jobs and the Meta switch lamps are open (this app has them on)', lamp(v, 'ops_live').open === true && lamp(v, 'meta_live').open === true);
  await setMake('RECOMMEND ONLY'); v = (await get('/api/ops/ads-autonomy?fresh=1')).j;
  ck('RECOMMEND ONLY: open (Make only suggests), and all three are open', lamp(v, 'make_agent').open === true && /RECOMMEND ONLY/.test(lamp(v, 'make_agent').text) && v.locks_open === true);
  await setMake('OFF'); v = (await get('/api/ops/ads-autonomy?fresh=1')).j;
  ck('OFF: open', lamp(v, 'make_agent').open === true && /OFF/.test(lamp(v, 'make_agent').text));
  await setMake(''); v = (await get('/api/ops/ads-autonomy?fresh=1')).j;
  ck('no Mode on the sheet: closed (Ops can’t tell, so it will not act)', lamp(v, 'make_agent').open === false && /can’t read/.test(lamp(v, 'make_agent').text));

  console.log('-- changing a state: who and when, and On needs the confirm');
  const noConfirm = await post({ action: 'setState', step: 'pause_non_converters', state: 'on' });
  ck('On without the confirmation is refused (400) and nothing changes', noConfirm.status === 400 && /needs your confirmation/.test(noConfirm.j.error) && (await get('/api/ops/ads-autonomy')).j.steps[0].state === 'recommend');
  ck('an unknown step or state is refused', (await post({ action: 'setState', step: 'overspend_pause', state: 'off' })).status === 400 && (await post({ action: 'setState', step: 'scale_winners', state: 'maybe' })).status === 400);
  const off = await post({ action: 'setState', step: 'scale_winners', state: 'off' });
  v = (await get('/api/ops/ads-autonomy')).j;
  ck('Off needs no confirmation; it is saved with who and when, and in the history', off.status === 200 && v.steps[1].state === 'off' && !!v.steps[1].by && !!v.steps[1].at && v.history[0].what === v.steps[1].title && v.history[0].from === 'Recommend only' && v.history[0].to === 'Off' && v.history[0].by === v.steps[1].by);
  const on = await post({ action: 'setState', step: 'pause_non_converters', state: 'on', confirm: true });
  v = (await get('/api/ops/ads-autonomy')).j;
  ck('On with the confirmation is saved, with who and when', on.status === 200 && v.steps[0].state === 'on' && v.steps[0].effective === 'on' && !!v.steps[0].by && v.history.length === 2);
  ck('the Ads role cannot change anything, and still sees the same', (await post({ action: 'setState', step: 'scale_winners', state: 'recommend' }, rb)).status === 403 && (await get('/api/ops/ads-autonomy', rb)).j.steps[1].state === 'off');
  await post({ action: 'setState', step: 'scale_winners', state: 'recommend' }); await post({ action: 'setState', step: 'pause_non_converters', state: 'recommend' });

  console.log('-- limits');
  ck('a limit outside its range is refused with the range in words', /whole number from 1 to 100/.test((await post({ action: 'saveLimits', step: 'pause_non_converters', values: { max_pauses_day: 0 } })).j.error) && (await post({ action: 'saveLimits', step: 'pause_non_converters', values: { max_changes_hour: 'lots' } })).status === 400);
  const sl = await post({ action: 'saveLimits', step: 'pause_non_converters', values: { max_pauses_day: 3, max_changes_hour: 4 } });
  v = (await get('/api/ops/ads-autonomy')).j;
  ck('saved limits show on the page, and are in the history', sl.status === 200 && v.steps[0].limits.max_pauses_day === 3 && v.steps[0].limits.max_changes_hour === 4 && v.history.some(h => /Most ad sets or ads paused in a day/.test(h.what) && h.from === '5' && h.to === '3'));
  ck('the Ads role cannot change a limit', (await post({ action: 'saveLimits', step: 'pause_non_converters', values: { max_pauses_day: 9 } }, rb)).status === 403);
  await post({ action: 'saveLimits', step: 'pause_non_converters', values: { max_pauses_day: 5, max_changes_hour: 30 } });

  console.log('-- the kill switch');
  await post({ action: 'setState', step: 'pause_non_converters', state: 'on', confirm: true });
  const k = await post({ action: 'kill', on: true }); v = (await get('/api/ops/ads-autonomy')).j;
  ck('on, with who and when; the step still says On but acts as Recommend only', k.status === 200 && v.kill.on === true && !!v.kill.by && !!v.kill.at && v.steps[0].state === 'on' && v.steps[0].effective === 'recommend');
  ck('the Ads role cannot press it', (await post({ action: 'kill', on: false }, rb)).status === 403 && (await get('/api/ops/ads-autonomy', rb)).j.kill.on === true);
  const page = await get('/ops/ads?view=autonomy');
  ck('the page is served with the tab and the heading', page.status === 200 && /Detailed controls/.test(page.text));

  console.log('-- the morning rules through the real cron route: nothing happens while the kill switch is on');
  await setMake('OFF');
  const w0 = (await writes()).length;
  const killed = await cron('/api/ops/ads-rules');
  ck('the route answers, makes no change at Meta (kill switch on), and reports nothing held or tripped', killed.status === 200 && (await writes()).length === w0 && killed.j.autonomy && killed.j.autonomy.tripped === false);
  await post({ action: 'kill', on: false });
  v = (await get('/api/ops/ads-autonomy')).j;
  ck('switched off again: the step is On as before', v.kill.on === false && v.steps[0].effective === 'on' && v.history.slice(0, 2).every(h => h.what === 'Pause all automatic changes'));
  await post({ action: 'setState', step: 'pause_non_converters', state: 'recommend' });

  console.log('-- nothing secret anywhere');
  const all = JSON.stringify((await get('/api/ops/ads-autonomy?fresh=1')).j) + (await get('/ops/ads?view=autonomy')).text + appLog();
  ck('no phone number, key or token in the answer, the page or the app’s log', !PHONE.test(all) && !/mock-ads-token|mock-twilio-token|CRON_SECRET|mock-cron-secret/.test(all), (all.match(PHONE) || [])[0]);
  ck('Meta saw no write at any point of this flow', (await writes()).length === 0);
}

if (PHASE === 'b') {
  console.log('-- the jobs paused and the Meta switch off: both lamps closed, and the page says what that means');
  await setMake('OFF'); const v = (await get('/api/ops/ads-autonomy?fresh=1')).j;
  ck('the jobs lamp is closed (“paused here”)', lamp(v, 'ops_live').open === false && /paused here/.test(lamp(v, 'ops_live').text));
  ck('the Meta switch lamp is closed (“only recorded, never sent to Meta”), so not all three are open even with Make OFF', lamp(v, 'meta_live').open === false && /only recorded/.test(lamp(v, 'meta_live').text) && lamp(v, 'make_agent').open === true && v.locks_open === false);
  await post({ action: 'setState', step: 'scale_winners', state: 'on', confirm: true });
  ck('a step can still be set On, and the page keeps saying the locks are not all open', (await get('/api/ops/ads-autonomy')).j.steps[1].state === 'on' && (await get('/api/ops/ads-autonomy')).j.locks_open === false);
  await post({ action: 'setState', step: 'scale_winners', state: 'recommend' });
}

if (PHASE === 'c') {
  console.log('-- the database is out of use');
  const g = await get('/api/ops/ads-autonomy');
  ck('the page API says so plainly, with no steps to change', g.status === 200 && g.j.db === false && /limit was reached|quota/i.test(g.j.dbReason) && !g.j.steps);
  const p = await post({ action: 'setState', step: 'scale_winners', state: 'on', confirm: true });
  ck('a change fails loudly (502) and says the database can’t be used', p.status === 502 && /database/.test(p.j.error));
  const w0 = (await writes()).length; await fetch(`${MT}/__world?name=trouble`); await setMake('OFF');
  const r = await cron('/api/ops/ads-rules');
  ck('the morning cron does not fail and does not touch Meta: it answers with the outage path (db:false)', r.status === 200 && r.j.db === false && (await writes()).length === w0, JSON.stringify(r.j).slice(0, 200));
  const w = await cron('/api/ops/ads-watch');
  ck('nor does the hourly watch: nothing automatic', w.status === 200 && w.j.db === false && (await writes()).length === w0);
  const m = await mails(), sent = m.sent || [];
  ck('the only mail is the email about the database (to the directors and the fallback address), with no phone number in it', sent.length > 0 && sent.every(x => /^\[URGENT\] Ads safety net: can’t reach its database/.test(x.subject) && !PHONE.test(x.html)), JSON.stringify(sent.map(x => x.subject)));
  ck('no phone number or key in the app’s log', !PHONE.test(appLog()) && !/mock-ads-token/.test(appLog()));
}
console.log(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);
