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
  // One request in two parts (Dec 19 2026, Two Tongues): put her two offerings together, one form saves both, she sees one card; then separate them
  const dj = await get(q);
  const j1 = await post(API, { action: 'group', email: T, name, keys: dj.data.allOfferings.map(x => x.key), mode: 'join', offerRaw: dj.data.offerRaw });
  t('put together as one request', j1.ok && /Put together as one/.test(j1.message), j1);
  const dg = await until(async () => { const d = await get(q); return new Set(d.data.offerings.map(x => x.group)).size === 1 && d.data.offerings.length === 2 ? d : null; });
  t('both now share one group', !!dg, dg?.data.offerings.map(x => x.group));
  const s3 = await post(API, { action: 'item', email: T, name, offering: dg.data.offerings[0].key, offerings: dg.data.offerings.map(x => x.key), title: 'Two Tongues workshop', description: 'One workshop in two sessions.', program: 'Workshop', docs: [], offerRaw: dg.data.offerRaw });
  t('one save covers both', s3.ok, s3);
  const dh = await until(async () => { const d = await get(q); return d.data.offerings.every(x => x.assignment.summary === 'Two Tongues workshop') ? d : null; });
  t('both carry the same title, description and program name', !!dh && dh.data.offerings.every(x => x.programName === 'Workshop' && /two sessions/.test(x.assignment.description)), dh?.data.offerings.map(x => x.assignment));
  {
    const br2 = await chromium.launch(), errs2 = [];
    const c2 = await br2.newContext({ viewport: { width: 1280, height: 1000 } }); await c2.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
    const p2 = await c2.newPage(); p2.on('pageerror', e => errs2.push(e.message));
    await p2.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' }); await p2.waitForSelector('.ob-rail', { timeout: 60000 });
    await p2.locator('.ob-step', { has: p2.locator('b', { hasText: /^Welcome$/ }) }).click(); await wait(800);
    const pt = await p2.locator('.ob-panel').innerText();
    t('the editor shows one item in two parts, one form and a way to separate them', await p2.locator('.ob-panel .ob-setup').count() === 1 && /one request in 2 parts/.test(pt) && /Treat these separately/.test(pt), pt.slice(0, 1200));
    await p2.locator('.ob-panel').screenshot({ path: O + '/own-settings-joined.png' });
    await p2.locator('.ob-panel-head').getByRole('button', { name: 'See it in the preview' }).click(); await wait(1500);
    const tt = await p2.locator('.t-wrap').innerText();
    t('she sees one card with both sessions', (tt.match(/Two Tongues workshop/g) || []).length === 1 && /Workshop/.test(tt), tt.slice(0, 900));
    await p2.locator('.t-wrap').screenshot({ path: O + '/own-settings-joined-teacher.png' });
    t('no page errors (joined)', !errs2.length, errs2);
    await br2.close();
  }
  const a1 = await post(API, { action: 'group', email: T, name, keys: dh.data.offerings.map(x => x.key), mode: 'apart', offerRaw: dh.data.offerRaw });
  t('separated again', a1.ok && /Separated/.test(a1.message), a1);
  const da = await until(async () => { const d = await get(q); return new Set(d.data.offerings.map(x => x.group)).size === 2 ? d : null; });
  t('each has its own form again, keeping what was saved', !!da && da.data.offerings.every(x => x.assignment.summary === 'Two Tongues workshop'), da?.data.offerings.map(x => x.group));
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
