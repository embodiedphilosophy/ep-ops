// One teacher's onboarding, item by item (Dec 19 2026, Jake: "itemize what Mary is signed up for as a tickable set of choices. Then each one
// ticked produces an auto-populated form with the existing descriptions and titles", saved just for her). The mock's mary@ (two offerings).
// Fresh run.sh (MOCK_RESEND=1), then `source scripts/ops-test/env.sh`. Mock only; the Blob upload itself isn't exercised (no store here).
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com', T = 'mary@example.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = J) => fetch(B + u, { headers: { Cookie: `ep_ops=${ck(who)}` } }).then(r => r.json());
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 600)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));
const until = async (f, n = 15) => { let v; for (let i = 0; i < n; i++) { v = await f(); if (v) return v; await wait(3000); } return v; };
const API = '/api/ops/onboarding', q = `${API}?email=${encodeURIComponent(T)}`;
const pagesWrites = () => (fs.readFileSync(O + '/mock.log', 'utf8').match(/WROTE 'Course Pages'|APPENDED 'Course Pages'|APPENDED Course Pages/g) || []).length;

(async () => {
  const d0 = await get(q), name = 'Mary Reilly Nichols';
  const list = d0.data.allOfferings || [];
  t('the editor gets everything she’s on, all ticked to start', list.length === 2 && list.every(x => x.on) && d0.data.offerings.length === 2, list);
  const [o, other] = d0.data.offerings;
  // Untick one: it leaves her onboarding (not her schedule)
  const p1 = await post(API, { action: 'pick', email: T, name, on: [o.key], offerRaw: d0.data.offerRaw });
  t('unticking one saves', p1.ok && /about 1 of the 2/.test(p1.message), p1);
  const d1 = await until(async () => { const d = await get(q); return d.data.offerings.length === 1 ? d : null; });
  t('her onboarding is now about the ticked one only, and the list still shows both', !!d1 && d1.data.offerings[0].key === o.key && d1.data.allOfferings.length === 2 && d1.data.allOfferings.find(x => x.key === other.key)?.on === false, d1?.data.allOfferings);
  t('unticking everything is refused', /at least one/.test((await post(API, { action: 'pick', email: T, name, on: [], offerRaw: d1.data.offerRaw })).error || ''));
  t('a stale tick is refused', (await post(API, { action: 'pick', email: T, name, on: [o.key, other.key], offerRaw: '' })).status === 409);
  const before = pagesWrites();
  // The one form: title, description, program, what she owes, documents
  const task = (d1.data.offerings[0].allDeliverables || [])[0]?.task;
  t('a pasted link is refused as a document', /Upload documents here/.test((await post(API, { action: 'item', email: T, name, offering: o.key, title: 'x', docs: [{ name: 'A', url: 'https://example.com/a.pdf' }], offerRaw: d1.data.offerRaw })).error || ''));
  const doc = { name: 'Open Session outline', url: 'https://abc123.public.blob.vercel-storage.com/assignments/open-session/outline-x1.pdf' };
  const s1 = await post(API, { action: 'item', email: T, name, offering: o.key, title: 'Lead the Open Session on 9 January', description: 'A 90-minute teaching with practice.\nSādhana School students and mentees.', program: 'Saturday Open Session with Mary', drop: task ? [task] : [], docs: [doc], offerRaw: d1.data.offerRaw });
  t('saved for her', s1.ok && /Saved for Mary/.test(s1.message) && /1 document/.test(s1.message), s1);
  t('the program’s own settings weren’t touched', pagesWrites() === before);
  const d2 = await until(async () => { const d = await get(q); return d.data.offerings[0]?.assignment.summary ? d : null; });
  const o2 = d2?.data.offerings[0];
  t('her title, description, program name, document and what she owes are hers', !!o2 && o2.assignment.summary === 'Lead the Open Session on 9 January' && /mentees/.test(o2.assignment.description) && o2.assignment.docs[0]?.url === doc.url && o2.programName === 'Saturday Open Session with Mary' && (!task || !o2.deliverables.some(x => x.task === task)), o2 && { a: o2.assignment, p: o2.programName });

  // The editor and what she sees
  const br = await chromium.launch(), errs = [];
  const c = await br.newContext({ viewport: { width: 1280, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' }); await p.waitForSelector('.ob-rail', { timeout: 60000 });
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Welcome$/ }) }).click(); await wait(800);
  const panel = await p.locator('.ob-panel').innerText();
  t('the Welcome step lists what she’s signed up for, one ticked', /What Mary is signed up for/.test(panel) && await p.locator('.ob-panel .ob-card').nth(1).locator('input[type=checkbox]:checked').count() === 1, panel.slice(0, 900));
  t('one form for the ticked one, filled in, no “save for everyone”', await p.locator('.ob-panel .ob-setup').count() === 1 && await p.locator('.ob-setup input').nth(1).inputValue() === 'Lead the Open Session on 9 January' && !/Save for everyone/.test(panel), panel.slice(0, 1500));
  await p.locator('.ob-panel').screenshot({ path: O + '/own-settings-editor.png' });
  // Tick the other back: its form opens, filled in from the schedule
  await p.locator('.ob-panel .ob-card').nth(1).locator('input[type=checkbox]:not(:checked)').click(); await wait(4000);
  await p.waitForFunction(() => document.querySelectorAll('.ob-panel .ob-setup').length === 2, null, { timeout: 30000 }).catch(() => {});
  const forms = p.locator('.ob-panel .ob-setup');
  t('ticking the other opens its form, its title already in', await forms.count() === 2 && (await forms.nth(1).locator('input').nth(1).inputValue()).length > 0);
  await p.locator('.ob-panel-head').getByRole('button', { name: 'See it in the preview' }).click(); await wait(1500);
  const txt = await p.locator('.t-wrap').innerText();
  t('she sees her title, description, program name and the document', /Lead the Open Session on 9 January/.test(txt) && /mentees/.test(txt) && /Open Session outline/.test(txt) && /Saturday Open Session with Mary/.test(txt), txt.slice(0, 900));
  await p.locator('.t-wrap').screenshot({ path: O + '/own-settings-teacher.png' });
  await p.setViewportSize({ width: 390, height: 900 }); await wait(400);
  t('no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  t('no page errors', !errs.length, errs);
  await br.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
