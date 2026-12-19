// Fee and session length for a teacher on more than one offering (Dec 19 2026: "when someone is signed up for more than one thing, the agreement
// section doesn't give an option to enter the amount or the time of the session"). The mock's abha@ (two lectures, no agreement yet): each offering
// gets its own fee and length in the Agreement step, the General Teaching Agreement lists them, and signing files a fee line per offering for Payroll.
// Fresh run.sh (MOCK_RESEND=1), then `source scripts/ops-test/env.sh`. Mock only.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com', T = 'abha@example.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = J) => fetch(B + u, { headers: { Cookie: `ep_ops=${ck(who)}` } }).then(r => r.json());
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 600)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));
const until = async (f, n = 15) => { let v; for (let i = 0; i < n; i++) { v = await f(); if (v) return v; await wait(3000); } return v; };

(async () => {
  const q = `/api/ops/onboarding?email=${encodeURIComponent(T)}`;
  const d0 = await get(q), offs = d0.data.offerings, ag = d0.data.agreement;
  t('on two offerings, with the General Teaching Agreement to sign', offs.length === 2 && ag.status === 'needed' && !ag.kind, ag);
  t('each offering has a fee and length to set', (ag.terms || []).length === 2 && ag.terms.every(x => x.kind === 'offering' && !x.terms.fee), ag.terms);
  t('with no fees yet, the agreement still reads “as agreed”', /as agreed with EP in writing/.test(ag.text), ag.text.slice(0, 400));
  t('Check and send says which offerings have no fee', d0.checks.some(c => c[0] === 'warn' && /no fee is set for/.test(c[1])), d0.checks);
  const [a, b2] = ag.terms;
  const s1 = await post('/api/ops/onboarding', { action: 'terms', email: T, name: 'Abha Test', offering: a.key, terms: { fee: '300', unit: 'flat', minutes: '75', qa: true, qa_minutes: '15' }, before: ag.raw });
  t('the first offering’s fee and length save', s1.ok && /\$300 for the whole offering, 75 minutes/.test(s1.message) && !/can’t confirm/.test(s1.message), s1);
  const d1 = await until(async () => { const d = await get(q); return d.data.agreement.terms?.find(x => x.key === a.key)?.terms.fee ? d : null; });
  t('the agreement lists that fee and length next to it, and “as agreed” for the rest', !!d1 && /\$300 for the whole offering/.test(d1.data.agreement.text) && /sessions of 75 minutes/.test(d1.data.agreement.text) && /and otherwise as agreed/.test(d1.data.agreement.text), d1?.data.agreement.text);
  const s2 = await post('/api/ops/onboarding', { action: 'terms', email: T, name: 'Abha Test', offering: b2.key, terms: { fee: '150', unit: 'session', minutes: '60' }, before: d1.data.agreement.raw });
  t('the second saves too', s2.ok, s2);
  const d2 = await until(async () => { const d = await get(q); return d.data.agreement.terms?.every(x => x.terms.fee) ? d : null; });
  t('with every fee set, the agreement says so and Check and send is happy', !!d2 && /as set out for each offering above/.test(d2.data.agreement.text) && !/otherwise as agreed/.test(d2.data.agreement.text) && !d2.checks.some(c => /no fee is set/.test(c[1])), d2?.data.agreement.text);

  // The editor: one card per offering on the Agreement step
  const br = await chromium.launch(), errs = [];
  const c = await br.newContext({ viewport: { width: 1280, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' }); await p.waitForSelector('.ob-rail', { timeout: 60000 });
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Agreement$/ }) }).click(); await wait(800);
  const cards = p.locator('.ob-terms');
  t('the Agreement step has a fee and length card for each offering', await cards.count() === 2 && await cards.first().locator('input').first().inputValue() === '300' && /Fee and session length/.test(await cards.first().innerText()), await p.locator('.ob-panel').innerText());
  await p.locator('.ob-panel').screenshot({ path: O + '/offering-terms-editor.png' });
  await p.setViewportSize({ width: 390, height: 900 }); await wait(400);
  t('no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  t('no page errors', !errs.length, errs);
  await br.close();

  // Signing files the agreement and a fee line per offering
  const ok = await post('/api/teach/agreement', { name: 'Abha Test', agree: true }, T);
  t('the teacher signs', ok.ok && ok.agreement?.status === 'signed', ok);
  const log = fs.readFileSync(O + '/mock.log', 'utf8');
  t('a fee line for each offering is filed for Payroll', (log.match(/WROTE 'Faculty Invitations'.*"abha@example\.com","Offering"/g) || []).length === 2, log.slice(-1500));
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
