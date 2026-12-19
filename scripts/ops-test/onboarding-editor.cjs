// The onboarding studio's two views (Dec 18 2026): the Editor (the standard steps down the left, each with a switch to leave it out for
// this teacher, and the chosen step's settings and words) and the Preview, full width. Leaving steps out: saved on their Teachers row
// (onb_skip), the preview and the teacher's own flow drop them, finishing isn't blocked by a left-out agreement, put back again.
// Fresh run.sh, then `source scripts/ops-test/env.sh`. Mock only.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com', T = 'floss@example.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = u => fetch(B + u, { headers: { Cookie: `ep_ops=${ck(J)}` } }).then(r => r.json());
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 400)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));
const until = async (f, n = 20) => { let v; for (let i = 0; i < n; i++) { v = await f(); if (v) return v; await wait(3000); } return v; };

(async () => {
  // The API
  t('someone who can’t edit is refused', (await post('/api/ops/onboarding', { action: 'skip', email: T, skip: ['dashboard'] }, 'ichha@example.com')).status === 403);
  const s0 = await post('/api/ops/onboarding', { action: 'skip', email: T, name: 'Floss Harry', skip: ['dashboard', 'done', 'nonsense'] });
  t('leaving a step out saves; All set and unknown steps are ignored', s0.ok && /leaves out 1 step/.test(s0.message), s0);
  const d0 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${T}`); return d.data.skip?.includes('dashboard') ? d : null; });
  t('it reads back for the teacher', JSON.stringify(d0?.data.skip) === '["dashboard"]', d0?.data.skip);
  await post('/api/ops/onboarding', { action: 'skip', email: T, name: 'Floss Harry', skip: [] });
  await until(async () => !(await get(`/api/ops/onboarding?email=${T}`)).data.skip?.length);

  // A left-out agreement: Mary has the General Teaching Agreement to sign. Finishing is refused until it's signed, unless staff left it out.
  const M = 'mary@example.com';
  await post('/api/ops/onboarding', { action: 'skip', email: M, name: 'Mary Reilly Nichols', skip: ['agreement'] });
  await post('/api/ops/onboarding', { action: 'skip', email: M, name: 'Mary Reilly Nichols', skip: [] });
  const dm = await until(async () => { const d = await get(`/api/ops/onboarding?email=${M}`); return d.data?.agreement?.status === 'needed' && !d.data.skip?.length ? d : null; });
  t('Mary has an agreement to sign', !!dm, dm?.data?.agreement);
  const refused = await post('/api/teach/finish', {}, M);
  t('… so she can’t finish onboarding yet', refused.status === 400 && /agreement/i.test(refused.error || ''), refused);
  await post('/api/ops/onboarding', { action: 'skip', email: M, name: 'Mary Reilly Nichols', skip: ['agreement'] });
  const dm2 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${M}`); return d.data.skip?.includes('agreement') ? d : null; });
  t('with the agreement step left out, her onboarding no longer waits on it', dm2 && dm2.data.agreement.status === 'needed');
  const fin = await post('/api/teach/finish', {}, M);
  t('… and she can finish', fin.ok, fin);

  // In the browser
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  await p.goto(`${B}/ops/teachers?view=onboarding&email=${T}`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.ob-rail', { timeout: 60000 });
  t('opens on the Editor, with the standard steps listed', (await p.locator('.ob-head .ob-views button.on').innerText()) === 'Editor' && await p.locator('.ob-rail li').count() === 11);
  t('the preview isn’t squeezed beside it', await p.locator('.ob-frame').count() === 0);
  const rail = await p.locator('.ob-rail').innerText();
  t('each step says where it stands', /Welcome\s+Included/.test(rail) && /All set\s+Always last/.test(rail) && /Check and send/.test(rail), rail);
  await p.screenshot({ path: O + '/onboarding-editor.png' });

  // Choosing a step opens its settings and words
  await p.locator('.ob-step', { hasText: 'Bio & headshot' }).click();
  t('a step opens its own settings and words', /Their bio and headshot/.test(await p.locator('.ob-panel').innerText()) && await p.locator('.ob-panel .ob-scope').count() >= 0);

  // Leave the dashboard tour out
  await p.locator('.ob-rail li', { hasText: 'Dashboard tour' }).locator('.ob-switch input').click();
  await p.waitForSelector('.ob-rail li.off', { timeout: 30000 });
  t('switched off, the step is marked left out', /Left out for/.test(await p.locator('.ob-rail li.off').innerText()));
  await p.locator('.ob-step', { hasText: 'Dashboard tour' }).click();
  t('the step explains it’s left out and offers to put it back', /won’t see this step/.test(await p.locator('.ob-panel').innerText()) && await p.getByRole('button', { name: 'Put this step back' }).count() === 1);

  // The Preview, full width, without the left-out step
  await p.locator('.ob-views button', { hasText: 'Preview' }).click();
  await p.waitForSelector('.ob-frame .t-rail', { timeout: 30000 });
  const steps = await p.locator('.ob-frame .t-rail').innerText();
  t('the preview leaves the step out', !/Your dashboard/.test(steps) && /All set/.test(steps), steps);
  const w = await p.locator('.ob-preview').evaluate(e => e.getBoundingClientRect().width), W = await p.locator('.ob-studio').evaluate(e => e.getBoundingClientRect().width);
  t('the preview takes the full width', w > W - 4, `${w} of ${W}`);
  await p.screenshot({ path: O + '/onboarding-preview.png' });
  // Edit this step: back to the Editor, on that step
  await p.locator('.ob-frame .t-rail button', { hasText: 'Bio & headshot' }).click();
  await p.getByRole('button', { name: 'Edit this step' }).click();
  t('Edit this step opens it in the Editor', (await p.locator('.ob-rail li.cur').innerText()).includes('Bio & headshot'));
  // See it in the preview: opens the preview on that step
  await p.getByRole('button', { name: 'See it in the preview' }).click();
  await p.waitForSelector('.ob-frame .t-rail li.cur', { timeout: 30000 });
  t('See it in the preview opens on that step', /Bio & headshot/.test(await p.locator('.ob-frame .t-rail li.cur').innerText()));

  // Put it back
  await p.locator('.ob-views button', { hasText: 'Editor' }).click();
  await p.locator('.ob-rail li', { hasText: 'Dashboard tour' }).locator('.ob-switch input').click();
  await until(async () => (await p.locator('.ob-rail li.off').count()) === 0, 10);
  t('put back, every step is included again', (await p.locator('.ob-rail li.off').count()) === 0);

  // Check and send holds the checks and the send button
  await p.getByRole('button', { name: /Check and send/ }).first().click();
  const send = await p.locator('.ob-panel').innerText();
  t('Check and send shows the checks and the invitation', /Before you send/.test(send) && /Send the onboarding invitation/.test(send), send.slice(0, 300));

  // Phone width
  await p.setViewportSize({ width: 390, height: 844 }); await wait(500);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  t('no sideways scroll on a phone', over <= 1, over);
  await p.screenshot({ path: O + '/onboarding-editor-phone.png', fullPage: true });
  t('no page errors', !errs.length, errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
