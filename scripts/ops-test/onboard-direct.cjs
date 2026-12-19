// Teacher Outreach: a teacher who already agreed by email or in person (Dec 18 2026). Write to a teacher › "Already agreed" records their yes
// with no first email and no invitation, puts them on the session and opens their onboarding; a conversation's "They've agreed by email"
// does the same from an open conversation; the onboarding offers what we already hold about them and saves it to their profile. Nothing is
// sent to the teacher. Fresh run.sh, then `source scripts/ops-test/env.sh`. Mock only.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 400)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));
const NEW = 'abha.direct@example.com';
(async () => {
  t('someone who can’t invite can’t record a yes', (await post('/api/ops/faculty', { action: 'agreed', name: 'X', email: 'x@example.com', offering: 'event:E901' }, 'ichha@example.com')).status === 403);
  const logBefore = fs.readFileSync(O + '/mock.log', 'utf8').length;
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  // 1. Write to a teacher › Already agreed
  await p.goto(`${B}/ops/teachers?view=invitations&new=1`, { waitUntil: 'networkidle' });
  await p.getByText('Already agreed, by email or in person').click();
  t('the letter and subject are gone in this mode', await p.locator('#iv-subject').count() === 0 && await p.locator('#iv-fee').count() === 1);
  await p.fill('#iv-name', 'Abha Rajbhandari'); await p.fill('#iv-email', NEW);
  const opt = await p.$$eval('#iv-off option', os => os.map(o => o.value).find(v => v.startsWith('event:')));
  await p.selectOption('#iv-off', opt); await p.fill('#iv-fee', '150');
  await p.getByRole('button', { name: 'Record their yes and open onboarding' }).click();
  await p.waitForURL(/ob=1/, { timeout: 40000 });
  await p.waitForSelector('dialog[open] .ob-rail', { timeout: 60000 });
  t('it lands on their onboarding, over the conversation', /^Review .*’s onboarding$/.test(await p.locator('dialog[open] h2').first().innerText()));
  await p.locator('dialog .ob-step', { has: p.locator('b', { hasText: /^Bio & headshot$/ }) }).click(); await p.waitForTimeout(400);
  t('what we already hold about them is offered', /Their profile under abha@example.com/.test(await p.locator('dialog .ob-fill').innerText()), await p.locator('dialog .ob-fill').innerText());
  await p.locator('dialog .ob-found-x').first().getByRole('button', { name: /Use this/ }).click();
  t('using it fills in the bio', /Devī traditions/.test(await p.locator('dialog .ob-fill textarea').inputValue()));
  await p.locator('dialog .ob-fill').getByRole('button', { name: 'Save to their profile' }).click();
  await p.waitForFunction(() => /Saved to/.test(document.querySelector('dialog [role=status]')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  // What we hold is shown under Check and send
  const toSend = async () => { await p.waitForSelector('dialog[open] .ob-rail', { timeout: 60000 }).catch(() => {}); await p.locator('dialog .ob-step', { has: p.locator('b', { hasText: /^Check and send$/ }) }).click().catch(() => {}); await wait(400); };
  await toSend();
  let on = ''; for (let i = 0; i < 20; i++) { on = await p.locator('dialog .ob-filed').innerText().catch(() => ''); if (/✓ Bio on file/.test(on)) break; await wait(3000); await p.reload({ waitUntil: 'networkidle' }); await toSend(); }
  t('saved to their profile: the bio is now on file', /✓ Bio on file/.test(on), on);
  t('… and the preview shows it as on file', /We have you on file/.test(await (async () => { await p.locator('dialog .ob-head .ob-views button', { hasText: 'Preview' }).click(); await p.waitForSelector('dialog .ob-frame .t-rail', { timeout: 30000 }); await p.locator('dialog .ob-frame .t-rail button', { hasText: 'Bio & headshot' }).click(); await wait(500); return p.locator('dialog .ob-frame').innerText(); })()));
  await p.locator('dialog .close').click(); await wait(1500);
  const thread = await p.locator('article.ib-thread').innerText();
  t('the conversation says it was agreed outside Ops, with no invitation shown', /agreed outside Ops/i.test(thread) && !/THE INVITATION/i.test(thread), thread.slice(0, 600));
  t('the track has one step: Agreed outside Ops', /Agreed outside Ops/.test(await p.locator('.ib-track').innerText()));
  const log = fs.readFileSync(O + '/mock.log', 'utf8').slice(logBefore);
  t('the teacher was put on the session (mock sheet write)', /Teachers & Hosts|Teacher\/Host Emails/.test(log));
  t('nothing was sent to the teacher', !new RegExp(NEW.replace('.', '\\.')).test(log.split('\n').filter(l => /resend|gmail|send/i.test(l)).join('\n')));
  // 2. From an open conversation: "They've agreed by email"
  const ask = await post('/api/ops/faculty', { action: 'ask', name: 'Bo Lind', email: 'bo.direct@example.com', offering: opt, subject: 'A talk?', body: 'Dear Bo, would you?' });
  await p.goto(`${B}/ops/teachers?view=invitations&t=inv:${ask.id}`, { waitUntil: 'networkidle' });
  for (let i = 0; i < 15 && !(await p.getByRole('button', { name: /They’ve agreed by email/ }).count()); i++) { await wait(4000); await p.reload({ waitUntil: 'networkidle' }); }
  await p.getByRole('button', { name: /They’ve agreed by email/ }).click();
  await p.waitForURL(/ob=1/, { timeout: 40000 });
  t('an open conversation becomes the yes, and opens onboarding', /inv%3AF|inv:F/.test(p.url()) && p.url().includes(ask.id));
  await p.waitForSelector('dialog[open] .ob-rail', { timeout: 60000 });
  await p.screenshot({ path: O + '/onboard-direct.png' });
  t('no page errors', !errs.length, errs);
  const m = await b.newContext({ viewport: { width: 390, height: 900 } }); await m.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const q = await m.newPage(); await q.goto(`${B}/ops/teachers?view=invitations&new=1`, { waitUntil: 'networkidle' }); await q.getByText('Already agreed, by email or in person').click();
  t('phone: no sideways scroll', await q.evaluate(() => { const d = document.querySelector('dialog[open]'); return (!d || d.scrollWidth <= d.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth + 1; }));
  await b.close(); console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
