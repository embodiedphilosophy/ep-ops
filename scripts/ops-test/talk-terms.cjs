// Terms for a talk (Dec 19 2026): a teacher giving a talk inside a program confirms its fee, length and Q&A instead of the full agreement.
// The mock's Test Retreat 2027 lecturer. Fresh run.sh (MOCK_RESEND=1), then `source scripts/ops-test/env.sh`. Mock only.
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
  const me = people.find(p => /map of attention|Attention as a practice/.test(p.next?.title || ''));
  t('the retreat’s lecturer is on the onboarding list', !!me, people.map(p => p.next?.title));
  const T = me.email, q = `/api/ops/onboarding?email=${encodeURIComponent(T)}`;
  const d0 = await get(q), o = d0.data.offerings[0];
  t('their agreement step is the talk’s terms, not complete yet', d0.data.agreement?.kind === 'talk' && d0.data.agreement.status === 'needed' && d0.data.agreement.ready === false && d0.data.agreement.talks?.[0]?.key === o.key, d0.data.agreement);
  t('Check and send warns the terms aren’t complete', d0.checks.some(c => c[0] === 'warn' && /terms for their talk aren’t complete/.test(c[1])), d0.checks);
  // Confirming before they're set is refused; finishing onboarding isn't held up
  const early = await post('/api/teach/agreement', { name: 'Sam Speaker', agree: true }, T);
  t('they can’t confirm terms that aren’t set', early.status >= 400 && /still settling/.test(early.error || ''), early);
  t('a fee that isn’t a number is refused', /should be a number/.test((await post('/api/ops/onboarding', { action: 'terms', email: T, name: 'Sam Speaker', offering: o.key, terms: { fee: 'lots' }, before: '' })).error || ''));
  const half = await post('/api/ops/onboarding', { action: 'terms', email: T, name: 'Sam Speaker', offering: o.key, terms: { fee: '250', minutes: '60', qa: true }, before: '' });
  t('a Q&A without a length saves, but says it can’t be confirmed yet', half.ok && /can’t confirm until/.test(half.message), half);
  const d1 = await until(async () => { const d = await get(q); return d.data.agreement.raw ? d : null; });
  const full = await post('/api/ops/onboarding', { action: 'terms', email: T, name: 'Sam Speaker', offering: o.key, terms: { fee: '250', unit: 'flat', minutes: '60', qa: true, qa_minutes: '15' }, all: true, before: d1.data.agreement.raw });
  t('saved for everyone in the program', full.ok && /Saved for \d+ teacher/.test(full.message) && /\$250 for the talk, 60 minutes, with 15 minutes of Q&A/.test(full.message), full);
  const d2 = await until(async () => { const d = await get(q); return d.data.agreement.ready ? d : null; });
  t('now ready to confirm', !!d2 && d2.data.agreement.talks[0].terms.qa_minutes === '15', d2?.data.agreement);
  t('a stale save is refused', (await post('/api/ops/onboarding', { action: 'terms', email: T, name: 'Sam Speaker', offering: o.key, terms: { fee: '1' }, before: '' })).status === 409);

  // The editor and the teacher's view
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1280, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' }); await p.waitForSelector('.ob-rail', { timeout: 60000 });
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Agreement$/ }) }).click(); await wait(800);
  const card = p.locator('.ob-terms');
  t('the Agreement step shows the talk’s terms to edit', await card.count() === 1 && await card.locator('input').first().inputValue() === '250' && /Their talk’s terms, to confirm/.test(await p.locator('.ob-panel-head').innerText()));
  const pt = await p.locator('.ob-panel').innerText();
  t('only the talk’s words are offered to edit', /Talk: heading/.test(pt) && !/Heading once signed/.test(pt), pt.slice(0, 1500));
  await card.screenshot({ path: O + '/talk-terms-editor.png' });
  await p.locator('.ob-panel-head').getByRole('button', { name: 'See it in the preview' }).click(); await wait(1500);
  const txt = await p.locator('.t-wrap').innerText();
  t('the teacher sees the fee, the length and the Q&A', /\$250 for the talk/.test(txt) && /60 minutes, including about 15 minutes of Q&A/.test(txt) && /Yes: questions from participants/.test(txt) && /Confirm/.test(txt), txt.slice(0, 900));
  t('the step is called “Talk details”', /Talk details/.test(await p.locator('.t-wrap nav, .t-wrap ol, .t-wrap').first().innerText()));
  await p.locator('.t-wrap').screenshot({ path: O + '/talk-terms-teacher.png' });
  await p.setViewportSize({ width: 390, height: 900 }); await wait(400);
  t('no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  t('no page errors', !errs.length, errs);
  await b.close();

  // The teacher confirms: filed as a signed Talk with the fee
  const ok = await post('/api/teach/agreement', { name: 'Sam Speaker', agree: true }, T);
  t('the teacher confirms', ok.ok && ok.agreement?.status === 'signed' && ok.agreement.kind === 'talk', ok);
  const again = await post('/api/teach/agreement', { name: 'Sam Speaker', agree: true }, T);
  t('confirming again files nothing new', again.ok && again.agreement?.id === ok.agreement.id, [again.agreement?.id, ok.agreement?.id]);
  const d3 = await until(async () => { const d = await get(q); return d.data.agreement.status === 'signed' ? d : null; });
  t('the step is done, and Check and send says so', !!d3 && d3.checks.some(c => /confirmed the terms for their talk/.test(c[1])), d3?.checks);
  const page = await fetch(B + d3.data.agreement.link).then(r => r.text());
  t('the confirmed terms have their own printable page, with the fee and the length', /\$250 for the talk/.test(page) && /60 minutes, including about 15 minutes of Q&amp;A|60 minutes, including about 15 minutes of Q&A/.test(page) && /Sam Speaker/.test(page), page.replace(/<[^>]+>/g, ' ').slice(0, 600));
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
