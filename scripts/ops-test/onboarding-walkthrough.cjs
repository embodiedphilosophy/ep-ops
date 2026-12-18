// The onboarding walkthrough (Dec 18 2026): Teacher Outreach's "See their onboarding, step by step" pop-up, the simple tracker for a single
// talk, "Before you send" (bio and headshot on file, the checks), words for one program only, and Send me a test.
// Fresh run.sh (add MOCK_RESEND=1 to see the test email reach the mock's recorder), then `source scripts/ops-test/env.sh`.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com', ABHA = 'abha@example.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = J) => fetch(B + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${ck(who)}` } });
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x).slice(0, 400)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));

(async () => {
  // 1. What the studio reads for one teacher
  const j = await get(`/api/ops/onboarding?email=${ABHA}`).then(r => r.json());
  t('checks come with the teacher', Array.isArray(j.checks) && j.checks.length >= 5, j.checks);
  t('bio and headshot on file are seen, part by part', j.data.filed?.bio && j.data.filed?.photo && /photo\/abha/.test(j.data.filed.photo_url), j.data.filed);
  t('each offering knows its program', j.data.offerings.every(o => typeof o.scope === 'string' && o.scope), j.data.offerings.map(o => o.scope));
  t('the email check says email isn’t set up (mock without a mail key) or is', j.checks.some(c => /Email (is|isn’t) set up/.test(c[1])));
  const scope = j.data.offerings[0]?.scope;

  // 2. Words for one program only
  const before = j.data.copy.welcome_lede;
  const s1 = await post('/api/ops/onboarding', { action: 'copy', key: 'welcome_lede', text: 'Only for this program: about fifteen minutes.', scope });
  t('saving for one program', s1.ok && s1.text === 'Only for this program: about fifteen minutes.', s1);
  t('a made-up program is refused', (await post('/api/ops/onboarding', { action: 'copy', key: 'welcome_lede', text: 'x', scope: 'no such/scope' })).status >= 400);
  t('someone who can’t edit is refused', (await post('/api/ops/onboarding', { action: 'copy', key: 'welcome_lede', text: 'x', scope }, 'ichha@example.com')).status === 403);
  let k = {}; for (let i = 0; i < 30; i++) { k = await get(`/api/ops/onboarding?email=${ABHA}`).then(r => r.json()); if (k.data.copyBy?.[scope]?.welcome_lede) break; await wait(5000); }
  t('the program’s own words come back', k.data.copyBy?.[scope]?.welcome_lede === 'Only for this program: about fifteen minutes.', k.data.copyBy);
  t('the general words are untouched', k.data.copy.welcome_lede === before);

  // 3. A test of the invitation to yourself
  const tst = await post('/api/ops/onboarding', { action: 'test', email: ABHA, name: 'Abha Rajbhandari' });
  if (process.env.RESEND_API_KEY) t('Send me a test goes to the person pressing it', tst.ok && tst.message.includes(J), tst);
  else t('Send me a test says plainly when email isn’t set up', tst.status === 503 && /isn’t set up/.test(tst.error), tst);

  // 4. A single talk: ask, formal invitation, yes
  const pop = await get('/ops/teachers?view=invitations&new=1').then(r => r.text());
  const ev = [...pop.matchAll(/value="(event:[^"]+)"/g)].map(m => m[1])[0];
  t('there is a single event to invite to', !!ev, ev);
  const ask = await post('/api/ops/faculty', { action: 'ask', name: 'Five Tattvas', email: 'five.walk@example.com', offering: ev, subject: 'A talk?', body: 'Dear Five, would you give a talk?' });
  const off = await post('/api/ops/faculty', { action: 'offer', id: ask.id, name: 'Five Tattvas', email: 'five.walk@example.com', offering: ev, kind: 'Lecture', fee: '200', fee_unit: 'flat', template: '' });
  const acc = off.link ? await post('/api/invite', { token: off.link.split('/invite/')[1].split('?')[0], action: 'accept' }) : {};
  t('they said yes', ask.id && (acc.ok || acc.status === 200), { ask, off: off.status, acc });
  const tu = `/ops/teachers?view=invitations&t=inv:${ask.id}`;
  let h = ''; for (let i = 0; i < 14; i++) { h = await get(tu).then(r => r.text()); if (h.includes('Five Tattvas') && h.includes('Finished onboarding')) break; await wait(5000); }
  t('a single talk shows the onboarding tracker on the right', h.includes('Finished onboarding') && h.includes('Bio &amp; headshot') && h.includes('Course page sent'));
  t('the conversation has the button', h.includes('See their onboarding, step by step'));

  // 5. In the browser: the pop-up, stepping through, Before you send, Only this program
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(B + tu, { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'See their onboarding, step by step' }).click();
  await p.waitForSelector('dialog[open] .ob-rail', { timeout: 40000 });
  t('the pop-up opens on the Editor, on their Welcome step', /Welcome/.test(await p.locator('dialog .ob-panel h3').first().innerText()));
  t('no teacher picker in the pop-up (fixed to this teacher)', await p.locator('dialog #ob-who').count() === 0);
  await p.locator('dialog .ob-step', { hasText: 'Check and send' }).click(); await wait(400);
  t('Before you send is under Check and send', await p.locator('dialog .ob-checks').count() === 1 && /No bio on file|Bio on file/.test(await p.locator('dialog .ob-filed').innerText()));
  await p.locator('dialog .ob-views button', { hasText: 'Preview' }).click(); await p.waitForSelector('dialog .ob-frame .t-h1', { timeout: 40000 });
  t('the Preview opens on their Welcome step', /Step 1 of/.test(await p.locator('dialog .ob-bar').innerText()));
  await p.locator('dialog .ob-frame .t-rail button', { hasText: 'Bio & headshot' }).click(); await wait(400);
  t('stepping on: the bar follows', /Bio & headshot/.test(await p.locator('dialog .ob-bar').innerText()));
  await p.locator('dialog').getByRole('button', { name: 'Edit this step' }).click(); await wait(400);
  t('Edit this step opens it in the Editor', /Bio & headshot/.test(await p.locator('dialog .ob-panel h3').first().innerText()) && /The words on this step/.test(await p.locator('dialog .ob-panel').innerText()));
  await p.screenshot({ path: O + '/walkthrough-pop.png' });
  await c.close();

  // Only one program's words, live in the preview, on Abha's onboarding (People → Onboarding)
  const c2 = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c2.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const q = await c2.newPage(); q.on('pageerror', e => errs.push(e.message));
  const qv = async v => { await q.locator('.ob-views button', { hasText: v }).click(); await q.waitForSelector(v === 'Preview' ? '.ob-frame .t-h1' : '.ob-rail', { timeout: 40000 }); };
  await q.goto(`${B}/ops/teachers?view=onboarding&email=${ABHA}`, { waitUntil: 'networkidle' }); await q.waitForSelector('.ob-rail', { timeout: 40000 });
  const ws = q.locator('.ob-panel > section.ob-card', { hasText: 'The words on this step' });
  t('the step opens on the program’s own words (they exist)', await ws.locator('.ob-scope button.on', { hasText: 'Only all' }).count() === 1);
  await qv('Preview');
  t('the preview shows the program’s own words', (await q.locator('.ob-frame').innerText()).includes('Only for this program: about fifteen minutes.'));
  await qv('Editor');
  const lede = ws.locator('.ob-f', { hasText: 'Introduction' }).locator('textarea').first();
  await lede.fill('Changed live for this program.');
  await qv('Preview');
  t('typed words show in the preview', (await q.locator('.ob-frame').innerText()).includes('Changed live for this program.'));
  await qv('Editor');
  await ws.locator('.ob-scope button', { hasText: 'Every program' }).click(); await wait(300);
  t('switching to Every program shows the general words in the box', (await lede.inputValue()) === before);
  await ws.locator('.ob-scope button', { hasText: 'Only all' }).click(); await wait(300);
  await ws.getByRole('button', { name: 'Undo' }).first().click(); await wait(300);
  t('Use the general wording is offered for the program’s own words', await q.getByRole('button', { name: 'Use the general wording' }).count() > 0);
  await q.getByRole('button', { name: 'Use the general wording' }).first().click(); await wait(2000);
  await qv('Preview');
  t('… and the preview goes back to the general words', (await q.locator('.ob-frame').innerText()).includes(before.slice(0, 40)));
  const m = await b.newContext({ viewport: { width: 390, height: 900 } }); await m.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const r = await m.newPage(); await r.goto(B + tu + '&ob=1', { waitUntil: 'networkidle' }); await r.waitForSelector('dialog[open] .ob-rail', { timeout: 40000 });
  t('phone: the pop-up has no sideways scroll', await r.evaluate(() => { const d = document.querySelector('dialog[open]'); return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1; }));
  await r.screenshot({ path: O + '/walkthrough-phone.png' });
  t('no page errors', !errs.length, errs);
  await b.close(); console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
