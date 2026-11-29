// The ad safety net with the database out of use, at API level against the running app (:3100, started by ads-outage.sh with ADS_TEST_DB_FAIL set) with the Meta mock (the trouble account),
// the Twilio mock and the mock's email recorder. `source env.sh`, then:
//   node ads-outage-api.mjs q   quota exceeded (the 402 the dashboard really got), Meta key set, Twilio set, mail key set, ADS_ALERT_FALLBACK_EMAIL set
//   node ads-outage-api.mjs a   login refused and no answer are worded plainly (a: auth)   node ads-outage-api.mjs t   (t: timeout)
//   node ads-outage-api.mjs c   quota exceeded, NO Meta key: nothing to watch, nobody is emailed
//   node ads-outage-api.mjs n   the database is fine: the normal path is unchanged (db: true, no outage email, the Safety page reads as before)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PHASE = process.argv[2] || 'q';
const B = 'http://localhost:3100', MT = 'http://localhost:4556', TW = 'http://localhost:4557', MK = 'http://localhost:4555';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0;
const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
const call = async (method, url, c = DIR, body) => { const r = await fetch(B + url, { method, redirect: 'manual', headers: { Cookie: `ep_ops=${c}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* a page */ } return { status: r.status, j, text }; };
const get = (u, c) => call('GET', u, c), post = (b, c) => call('POST', '/api/ops/ads-safety', c, b);
const CRON = { Authorization: `Bearer ${process.env.CRON_SECRET}` };
const cron = (u, headers = CRON) => fetch(B + u, { headers }).then(async r => ({ status: r.status, j: await r.json().catch(() => ({})) }));
const mails = async () => (await fetch(`${MK}/resend/__log`)).json(), tw = async () => (await (await fetch(`${TW}/__log`)).json());
const IN = '2026-12-01T18:11:00Z', OUT = '2026-12-01T17:11:00Z', NIGHT = '2026-12-02T00:31:00Z';   // 13:11, 12:11 and 19:31 in New York
const PHONE = /\+\d[\d ()-]{8,}/;
const SUBJECT = /^\[URGENT\] Ads safety net: can’t reach its database \(/;
await fetch(`${MT}/__reset`); await fetch(`${TW}/__reset`); await fetch(`${MK}/resend/__reset`); await fetch(`${MT}/__world?name=trouble`);
const rb = cookie('rebecka@example.com');

if (PHASE === 'q') {
  console.log('-- the watch: the database says "quota exceeded"');
  const hand = await cron(`/api/ops/ads-watch?key=${process.env.CRON_SECRET}&now=${IN}`, {});
  ck('a run by hand answers JSON (not a crash) with db:false and the plain reason', hand.status === 200 && hand.j.db === false && /the database host says a limit was reached or the project is paused/.test(hand.j.reason) && /exceeded the quota/.test(hand.j.reason), JSON.stringify(hand.j).slice(0, 300));
  ck('and sends nothing (a run by hand never emails unless asked)', hand.j.outage.sent === 0 && (await mails()).total === 0 && /outage=send/.test(hand.j.outage.note));
  ck('it still read Meta with the built-in thresholds: the Meta-only problems are listed, the ceilings and real sales are named as skipped', hand.j.outage.metaRead === true && hand.j.outage.serious.some(t => /still running after/.test(t)) && hand.j.outage.skippedChecks.includes('spending ceilings'), JSON.stringify(hand.j.outage));
  const off = await cron(`/api/ops/ads-watch?now=${OUT}`);
  ck('the real cron outside the 7, 13 and 19 o’clock slots sends nothing', off.status === 200 && off.j.db === false && off.j.outage.sent === 0 && off.j.outage.due === false && (await mails()).total === 0);
  const night = await cron(`/api/ops/ads-watch?now=${NIGHT}`);
  ck('nor at 19:31 (past the first half hour)', night.j.outage.sent === 0 && (await mails()).total === 0);
  const dry = await cron(`/api/ops/ads-watch?dry=1&now=${IN}`);
  ck('a preview inside the slot says what it would do and sends nothing', dry.j.db === false && dry.j.outage.sent === 0 && dry.j.outage.will_send === false && (await mails()).total === 0);
  const real = await cron(`/api/ops/ads-watch?now=${IN}`);
  ck('the real cron inside the slot: db:false with the reason, and two emails (the director from the Team tab and the fallback address)', real.j.db === false && real.j.outage.sent === 2 && real.j.outage.due === true, JSON.stringify(real.j.outage));
  const m1 = await mails();
  ck('exactly those two went out, each its own message', m1.total === 2 && m1.sent.map(x => x.to).sort().join() === 'backup.ops@example.test,jacob@embodiedphilosophy.com', JSON.stringify(m1.sent.map(x => x.to)));
  const text = m1.sent[0].html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  ck('the subject names the problem plainly and the count of serious ad problems', m1.sent.every(x => SUBJECT.test(x.subject) && /a limit was reached\), and \d+ serious ad problems? found$/.test(x.subject)), m1.sent[0].subject);
  ck('the words: can’t reach its database (reason). Until it can, alerts by text and WhatsApp are off and ad-spend ceilings are not being checked. Check Neon (your database host).', /The Ads safety net can’t reach its database \(the database host says a limit was reached or the project is paused \(Your account or project has exceeded the quota\.[^)]*\)\)\. Until it can, alerts by text and WhatsApp are off and ad-spend ceilings are not being checked\. Check Neon \(your database host\)\./.test(text), text.slice(0, 500));
  ck('it carries the serious problems the Meta checks found (past its end time)', /still running after/.test(text));
  ck('no phone number anywhere in the emails, and the Twilio mock saw nothing', m1.sent.every(x => !PHONE.test(x.html + x.subject)) && (await tw()).total === 0);
  const sendNow = await cron(`/api/ops/ads-watch?key=${process.env.CRON_SECRET}&outage=send&now=${OUT}`, {});
  ck('?outage=send by hand sends on request, whatever the hour', sendNow.j.outage.sent === 2 && (await mails()).total === 4);

  console.log('-- the daily rules job');
  const dayHand = await cron(`/api/ops/ads-rules?key=${process.env.CRON_SECRET}`, {});
  ck('by hand: answers db:false with the reason and sends nothing', dayHand.status === 200 && dayHand.j.db === false && /limit was reached/.test(dayHand.j.reason) && dayHand.j.outage.sent === 0 && (await mails()).total === 4);
  const dayDry = await cron('/api/ops/ads-rules?dry=1');
  ck('a preview sends nothing', dayDry.j.db === false && dayDry.j.outage.sent === 0 && (await mails()).total === 4);
  const day = await cron('/api/ops/ads-rules');
  ck('from the real cron: once a day, two emails', day.j.db === false && day.j.outage.sent === 2 && (await mails()).total === 6 && (await mails()).sent.slice(4).every(x => SUBJECT.test(x.subject)));

  console.log('-- the Safety net page and its API');
  const s = await get('/api/ops/ads-safety');
  ck('the API says plainly that the database can’t be used, with the reason, instead of an empty board', s.status === 200 && s.j.db === false && /limit was reached/.test(s.j.dbReason) && !s.j.board, JSON.stringify(s.j).slice(0, 200));
  const st = await get('/api/ops/ads-safety?settings=1');
  ck('the settings read says the same', st.status === 200 && st.j.db === false && /limit was reached/.test(st.j.dbReason));
  const sr = await get('/api/ops/ads-safety', rb);
  ck('the Ads role gets the same, plainly', sr.status === 200 && sr.j.db === false);
  ck('everyone else is still refused (Floss, 403)', (await get('/api/ops/ads-safety', cookie('floss@example.com'))).status === 403);
  const w = await post({ action: 'saveConfig', values: { zero_days: 2 } });
  ck('a save says it can’t be done because the database can’t be used, with the reason', w.status === 502 && /database can’t be used right now/.test(w.j.error) && /limit was reached/.test(w.j.error), JSON.stringify(w.j));
  ck('the page itself still opens', (await get('/ops/ads?view=safety')).status === 200);

  console.log('-- the other hourly jobs answer in JSON, never a crash');
  const sync = await cron('/api/ops/ads-sync'), hist = await cron('/api/ops/ads-history');
  ck('ads-sync and ads-history answer JSON with an error and no key or address', [sync, hist].every(r => r.status === 500 && typeof r.j.error === 'string' && !/postgres|https?:/i.test(r.j.error)), JSON.stringify([sync.j, hist.j]));

  console.log('-- nothing leaked');
  const logs = [fs.readFileSync(path.join(here, 'out/next.log'), 'utf8'), fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8'), JSON.stringify(await (await fetch(`${MT}/__log`)).json())].join('\n');
  ck('no phone number, key or password in the app log, the mock log or what Meta was sent', !PHONE.test(logs) && !/mock-twilio-token|mock-resend-key|ACmocktwilio/.test(logs));
  ck('the app log says the database is out, with the reason', /ads-watch: no database the database host says a limit was reached/.test(logs));
  const ml = await (await fetch(`${MT}/__log`)).json();
  ck('Meta saw only reads', ml.requests.length > 0 && ml.requests.every(r => !r.write && r.method === 'GET'));
}

if (PHASE === 'a' || PHASE === 't') {
  const [word, name] = PHASE === 'a' ? [/turned the login down: the password may have been changed/, 'the login is refused'] : [/didn’t answer in time/, 'the database does not answer'];
  const r = await cron(`/api/ops/ads-watch?key=${process.env.CRON_SECRET}`, {});
  ck(`${name}: the watch answers db:false and says so in plain words`, r.status === 200 && r.j.db === false && word.test(r.j.reason), r.j.reason);
  const s = await get('/api/ops/ads-safety');
  ck(`${name}: the Safety net API says the same`, s.j.db === false && word.test(s.j.dbReason));
  const inSlot = await cron(`/api/ops/ads-watch?now=${IN}`);
  ck(`${name}: the real cron in the slot emails with that wording in the subject`, inSlot.j.outage.sent === 2 && (await mails()).sent.every(x => SUBJECT.test(x.subject) && (PHASE === 'a' ? /the login was turned down/ : /no answer/).test(x.subject)), (await mails()).sent[0]?.subject);
  ck(`${name}: no password in anything`, !/password=|postgres/i.test(JSON.stringify(r.j) + JSON.stringify(s.j) + JSON.stringify(await mails())));
}

if (PHASE === 'c') {
  const r = await cron(`/api/ops/ads-watch?now=${IN}`);
  ck('with no Meta key (Ads not set up) and the database out: db:false, but nobody is emailed', r.status === 200 && r.j.db === false && r.j.outage.sent === 0 && /isn’t connected to Meta/.test(r.j.outage.note) && (await mails()).total === 0, JSON.stringify(r.j.outage));
  const d = await cron('/api/ops/ads-rules');
  ck('the daily job the same', d.j.db === false && d.j.outage.sent === 0 && (await mails()).total === 0);
}

if (PHASE === 'n') {
  console.log('-- the database is fine: the normal path');
  const r = await cron(`/api/ops/ads-watch?now=${IN}`);
  ck('the watch answers as before, with db:true, its board, its alerts and no outage section', r.status === 200 && r.j.db === true && r.j.board.length === 7 && Array.isArray(r.j.alerts) && !r.j.outage && r.j.alerts.length >= 5, JSON.stringify(r.j).slice(0, 200));
  const m = await mails();
  ck('no outage email went out (the ordinary alert emails, if any, are the usual ones)', m.sent.every(x => !SUBJECT.test(x.subject)) && m.total === m.sent.length);
  const s = await get('/api/ops/ads-safety');
  ck('the Safety net API reads as before (board, alerts, no db:false)', s.status === 200 && s.j.db !== false && s.j.board.length === 7 && s.j.alerts.open.length >= 5);
  const d = await cron('/api/ops/ads-rules');
  ck('the daily job answers as before', d.status === 200 && d.j.db !== false && !d.j.outage);
  ck('the hourly sync answers as before (nothing to sync)', (await cron('/api/ops/ads-sync')).j.campaigns === 0 && !(await cron('/api/ops/ads-sync')).j.error);
}
console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
