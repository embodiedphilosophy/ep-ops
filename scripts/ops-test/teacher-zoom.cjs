// Today for a teacher (Dec 19 2026): their own sessions in the next three weeks, each with its Zoom link (or that it's on its way), as the
// onboarding dashboard tour promises; the tour shows the real link. Fresh run.sh, then `source scripts/ops-test/env.sh`. Mock only.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = J) => fetch(B + u, { headers: { Cookie: `ep_ops=${ck(who)}` } }).then(r => r.json());
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));
const until = async (f, n = 15) => { let v; for (let i = 0; i < n; i++) { v = await f(); if (v) return v; await wait(3000); } return v; };


(async () => {
  const people = (await get('/api/ops/onboarding')).people || [];
  const soon = people.find(p => p.next?.date && p.next.date <= new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10)) || people.find(p => /Taught Today/.test(p.next?.title || ''));
  t('a teacher with a session in the next three weeks', !!soon, people.map(p => [p.next?.title, p.next?.date]));
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1280, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(soon.email), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${B}/ops?skip=1`, { waitUntil: 'networkidle' });
  const box = p.locator('.tb-teach');
  t('their dashboard lists their teaching for the next three weeks', await box.count() === 1 && /Your teaching · next three weeks/i.test(await box.innerText()), (await p.locator('body').innerText()).slice(0, 600));
  const rows = await box.locator('li').count(), links = await box.locator('a.join').count(), waits = await box.locator('.tb-teach-wait').count();
  t('each session has its Zoom link, or says it’s on its way', rows > 0 && links + waits === rows, { rows, links, waits });
  if (links) t('the link opens Zoom in a new tab', /^https?:\/\//.test(await box.locator('a.join').first().getAttribute('href')) && await box.locator('a.join').first().getAttribute('target') === '_blank');
  await box.screenshot({ path: O + '/teacher-zoom.png' });
  await p.setViewportSize({ width: 390, height: 900 }); await wait(400);
  t('no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  // Staff don't get the list (their Today is the team's)
  const s = await c.newPage(); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  await s.goto(`${B}/ops`, { waitUntil: 'networkidle' });
  t('staff don’t see a teaching list', await s.locator('.tb-teach').count() === 0);
  // The onboarding tour shows the real link
  await s.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(soon.email)}`, { waitUntil: 'networkidle' }); await s.waitForSelector('.ob-rail', { timeout: 60000 });
  await s.locator('.ob-views button', { hasText: 'Preview' }).click(); await wait(800);
  const tour = s.locator('.t-wrap').getByRole('button', { name: /Your dashboard/ });
  if (await tour.count()) { await tour.first().click(); await wait(800);
    const mt = await s.locator('.t-mmeet').innerText().catch(() => '');
    t('the tour shows the session’s real Zoom link (or that it’s coming)', mt && !/^Zoom link shows here$/m.test(mt) && (/zoom\.us|Zoom link shows here once|Joining details/.test(mt)), mt);
  } else console.log('(no dashboard step in this teacher’s onboarding)');
  t('no page errors', !errs.length, errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
