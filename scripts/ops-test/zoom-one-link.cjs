// Program page › Links › Join: a Zoom link made by hand already (Meditation Resolution: one meeting for all ten sessions), pasted once,
// goes on every coming session that has no link of its own; a change later only moves sessions that used the old link; sessions with a
// different link of their own are left alone. And the Circle-live-stream state offers the paste box. Fresh run.sh. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', PROG = 'P-ws-inner-pilgrimage';
let fails = 0; const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : String(typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400)); if (!fails && !c) {} if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs/${PROG}?step=2`, { waitUntil: 'networkidle' });
  const ids = (await p.$$eval('.ps-mod', els => els.map(e => e.id.replace('mod-', '')))).filter(Boolean);
  ok(ids.length >= 3, 'the program has sessions', ids);
  const call = body => p.evaluate(async x => { const r = await fetch('/api/ops/zoom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; }, body);
  const linkOf = id => p.evaluate(async i => (await (await fetch(`/api/ops/event?id=${i}`)).json()).values?.['Zoom Link'] || '', id);
  // One session already has a different link of its own
  const other = 'https://us02web.zoom.us/j/11111111111';
  await p.evaluate(async ([i, u]) => { const g = await (await fetch(`/api/ops/event?id=${i}`)).json(); await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: i, changes: { 'Zoom Link': u }, before: { 'Zoom Link': g.values['Zoom Link'] || '' } }) }); }, [ids[2], other]);
  const L = 'https://us02web.zoom.us/j/84252947892';
  const r = await call({ action: 'set', id: ids[0], link: L, before: '' });
  ok(r.ok && /without a link of their own/.test(r.message), 'pasting the first link: saved for every coming session without one', r);
  ok(await linkOf(ids[0]) === L && await linkOf(ids[1]) === L, 'the other sessions have it too');
  ok(await linkOf(ids[2]) === other, 'a session with its own different link is left alone');
  const L2 = 'https://us02web.zoom.us/j/22222222222';
  const r2 = await call({ action: 'set', id: ids[0], link: L2, before: L });
  ok(r2.ok && await linkOf(ids[1]) === L2 && await linkOf(ids[2]) === other, 'changing it later moves only the sessions that used the old link', r2);
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
