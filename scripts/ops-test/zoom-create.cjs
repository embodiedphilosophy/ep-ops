// Making Zoom links from a program page (Links › Join; app/ops/programs/ZoomLink.js → app/api/ops/zoom, lib/ops/zoomlinks.js), mock
// Zoom. A Zoom app missing its meeting scopes gets a plain message saying what Jacob should add, and nothing is made. "One Zoom link
// for all sessions": one recurring meeting, its link saved; asking again makes nothing new. The Saturday Open Sessions (a Circle
// series) switch to Zoom with "a Zoom link for each session": one meeting per session, each link on its own session and shown in
// Sessions, no longer in Circle; a weekend added later gets its own meeting at once. Non-editors get no button. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', M = process.env.M || 'http://localhost:4555', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const log = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
const scopes = ok => fetch(`${M}/zoom/__scopes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok }) });
const PG = `${U}/ops/programs/P-ws-inner-pilgrimage`;
(async () => {
  const b = await chromium.launch();
  const open = async c => { const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const p = await open(cookie);
  const join = () => p.locator('.pg-side section[aria-label="Links"] .pg-zoom');

  // A Zoom app without its meeting scopes: a clear message, nothing saved
  await scopes(false);
  await p.goto(PG); await p.waitForSelector('.pg-side section[aria-label="Links"]');
  ck('a Zoom series with no link offers both ways', await join().getByRole('button', { name: 'Create a Zoom link for each session' }).count() === 1 && await join().getByRole('button', { name: 'One Zoom link for all sessions' }).count() === 1);
  await join().getByRole('button', { name: 'One Zoom link for all sessions' }).click();
  await p.waitForSelector('.pg-zoom-msg.err', { timeout: 20000 });
  const err = await join().locator('.pg-zoom-msg.err').innerText();
  ck('missing scopes: says what to add in the Zoom app', /missing a permission/.test(err) && /meeting:write:meeting:admin/.test(err), err);
  ck('missing scopes: nothing created, nothing saved', !/ZOOM CREATE/.test(log()) && !/WROTE.*us02web\.zoom\.us\/j\/9/.test(log()));

  // With the scopes: one recurring meeting for the series, its link saved and shown
  await scopes(true);
  await join().getByRole('button', { name: 'One Zoom link for all sessions' }).click();
  await p.waitForFunction(() => /Made one Zoom meeting/.test(document.querySelector('section[aria-label="Links"] .pg-zoom')?.innerText || ''), null, { timeout: 20000 });
  const msg = await join().innerText();
  ck('the message says one meeting covers the three sessions', /all 3 coming sessions/.test(msg), msg);
  const created = log().split('\n').filter(l => l.startsWith('ZOOM CREATE'));
  ck('exactly one Zoom meeting made, recurring, tagged with the series', created.length === 1 && / 8 \[ep:ws-inner-pilgrimage\]/.test(created[0]), created.join(' | '));
  ck('the join link is saved on the session (Event Details)', /WROTE .*Event Details.*us02web\.zoom\.us\/j\/9000000000/.test(log()));
  await p.waitForTimeout(800); await p.reload(); await p.waitForSelector('.pg-side section[aria-label="Links"]');
  ck('after a reload the link shows under Join, with Change', /us02web\.zoom\.us\/j\/9000000000/.test(await join().innerText()) && await join().getByRole('button', { name: 'Change' }).count() === 1);
  ck('the buttons are gone once there is a link', await join().getByRole('button', { name: /Zoom link/ }).count() === 0);
  ck('the teacher can be sent the link', await join().getByRole('button', { name: 'Send teachers the link' }).count() === 1);
  // Pressing it again (from the API) makes nothing new
  const again = await p.evaluate(async () => (await fetch('/api/ops/zoom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: document.querySelector('section[aria-label="Links"]') && (await (await fetch('/api/ops/program?series=ws-inner-pilgrimage')).json()).sessions[0].id }) })).json());
  ck('again: nothing new, the same link', /already has a Zoom link/.test(again.message || '') && log().split('\n').filter(l => l.startsWith('ZOOM CREATE')).length === 1, JSON.stringify(again));

  // The Saturdays: a Circle series switched to its own Zoom meeting per session
  const OS = `${U}/ops/programs/P-ss-open-sessions`;
  await p.goto(OS); await p.waitForSelector('.pg-side section[aria-label="Links"]');
  ck('a Circle series offers to run on Zoom instead', /Run it on Zoom instead/.test(await join().innerText()));
  const before = log().split('\n').filter(l => l.startsWith('ZOOM CREATE')).length;
  await join().getByRole('button', { name: 'Create a Zoom link for each session' }).click();
  await p.waitForFunction(() => /one for each session/.test(document.querySelector('section[aria-label="Links"] .pg-zoom')?.innerText || ''), null, { timeout: 30000 });
  const made = log().split('\n').filter(l => l.startsWith('ZOOM CREATE')).slice(before);
  ck('one meeting per Saturday (three), each a single meeting tagged with its session', made.length === 3 && made.every(l => / 2 \[ep:E\d+\]/.test(l)), made.join(' | '));
  const os = await p.evaluate(async () => (await fetch('/api/ops/program?series=ss-open-sessions')).json());
  const links = os.sessions.map(x => x.values['Zoom Link']);
  ck('each Saturday has its own link saved', links.every(Boolean) && new Set(links).size === 3, links.join(' '));
  await p.waitForTimeout(800); await p.reload(); await p.waitForSelector('.ops-modules li', { timeout: 15000 });
  ck('Join shows the next Saturday’s link and says each has its own', /Each session has its own Zoom link/.test(await join().innerText()));
  ck('each session shows its Zoom link under Sessions', await p.locator('.ops-modules li .pg-zlink').count() === 3);
  ck('the Saturdays are no longer counted as taught in Circle', /Not taught in Circle/.test(await p.locator('details#circle > summary').innerText()));
  // A weekend added later gets its own Saturday meeting straight away
  const added = await p.evaluate(async () => (await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'add-session', series: 'ss-open-sessions' }) })).json());
  ck('a Saturday added later gets its own meeting', /its own Zoom meeting/.test(added.message || '') && log().split('\n').filter(l => l.startsWith('ZOOM CREATE')).length === before + 4, JSON.stringify(added));
  // The Sundays keep their one shared link, which can still be changed
  await p.goto(`${U}/ops/programs/P-su-practicum`); await p.waitForSelector('.pg-side section[aria-label="Links"]');
  ck('the Sundays keep one link, with Change', /80000000001/.test(await join().innerText()) && await join().getByRole('button', { name: 'Change' }).count() === 1);
  // Changing the shared Sunday link changes it on every coming Sunday that used it
  await join().getByRole('button', { name: 'Change' }).click();
  await join().locator('input[aria-label="Zoom link"]').fill('https://us02web.zoom.us/j/81111111111');
  await join().getByRole('button', { name: 'Save' }).click();
  await p.waitForFunction(() => /Saved for all/.test(document.querySelector('section[aria-label="Links"] .pg-zoom')?.innerText || ''), null, { timeout: 20000 });
  const su = await p.evaluate(async () => (await fetch('/api/ops/program?series=su-practicum')).json());
  ck('a changed Sunday link is saved on every coming Sunday', su.sessions.every(x => x.values['Zoom Link'] === 'https://us02web.zoom.us/j/81111111111'), su.sessions.map(x => x.values['Zoom Link']).join(' '));

  const ic = await open(as('ichha@example.com')); await ic.goto(PG); await ic.waitForSelector('.ops-tiles');
  ck('Ichha gets no button', await ic.getByRole('button', { name: /Zoom link/ }).count() === 0);
  const r = await ic.evaluate(async () => (await fetch('/api/ops/zoom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'E001' }) })).status);
  ck('and the API refuses her', r === 403, r);
  ck('no page errors', !p.errs.length && !ic.errs.length, [...p.errs, ...ic.errs].join());
  await b.close();

  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
