// One teacher's own settings and teaching assignment (Dec 19 2026, Jake: "I don't want to save for all of open sessions or all of practicum, I just
// want to save for this", and "add a summary and description to remind her and upload documents"). The mock's mary@ (two offerings).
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
  const d0 = await get(q), o = d0.data.offerings[0], name = 'Mary Reilly Nichols';
  t('starts on the program’s settings, with no assignment', o && !o.ownSet && !o.assignment.summary, o && { ownSet: o.ownSet, a: o.assignment });
  const task = (o.allDeliverables || [])[0]?.task;
  const before = pagesWrites();
  const s1 = await post(API, { action: 'offering', just: true, email: T, name, offering: o.key, program: 'Saturday Open Session with Mary', drop: task ? [task] : [], offerRaw: d0.data.offerRaw });
  t('saved just for her', s1.ok && /Saved just for Mary/.test(s1.message) && /Everyone else/.test(s1.message), s1);
  t('the program’s own settings weren’t touched', pagesWrites() === before);
  const d1 = await until(async () => { const d = await get(q); return d.data.offerings.find(x => x.key === o.key)?.ownSet ? d : null; });
  const o1 = d1?.data.offerings.find(x => x.key === o.key);
  t('she now sees her own program name and doesn’t owe what was taken out', !!o1 && o1.programName === 'Saturday Open Session with Mary' && (!task || (o1.dropped.includes(task) && !o1.deliverables.some(x => x.task === task))), o1 && { p: o1.programName, dropped: o1.dropped });
  t('a stale save is refused', (await post(API, { action: 'offering', just: true, email: T, name, offering: o.key, program: 'x', offerRaw: '' })).status === 409);

  const bad = await post(API, { action: 'assignment', email: T, name, offering: o.key, summary: 'x', docs: [{ name: 'A', url: 'https://example.com/a.pdf' }], offerRaw: d1.data.offerRaw });
  t('a pasted link is refused as a document', bad.status === 400 && /Upload documents here/.test(bad.error || ''), bad);
  const doc = { name: 'Open Session outline', url: 'https://abc123.public.blob.vercel-storage.com/assignments/open-session/outline-x1.pdf' };
  const s2 = await post(API, { action: 'assignment', email: T, name, offering: o.key, summary: 'Lead the Open Session on 9 January', description: 'A 90-minute teaching with practice.\nSādhana School students and mentees.', docs: [doc], offerRaw: d1.data.offerRaw });
  t('her teaching assignment saves', s2.ok && /Mary’s teaching assignment/.test(s2.message) && /1 document/.test(s2.message), s2);
  const d2 = await until(async () => { const d = await get(q); return d.data.offerings.find(x => x.key === o.key)?.assignment.summary ? d : null; });
  const o2 = d2?.data.offerings.find(x => x.key === o.key);
  t('the assignment is there, and her own settings kept', !!o2 && o2.assignment.docs[0]?.url === doc.url && /mentees/.test(o2.assignment.description) && o2.ownSet, o2?.assignment);
  t('her other offering is untouched', d2.data.offerings.filter(x => x.key !== o.key).every(x => !x.ownSet && !x.assignment.summary));

  // The editor and what she sees
  const br = await chromium.launch(), errs = [];
  const c = await br.newContext({ viewport: { width: 1280, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' }); await p.waitForSelector('.ob-rail', { timeout: 60000 });
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Welcome$/ }) }).click(); await wait(800);
  const panel = await p.locator('.ob-panel').innerText();
  t('the Welcome step has her teaching assignment and “Save just for Mary”', /Teaching assignment/.test(panel) && /Lead the Open Session/.test(await p.locator('.ob-panel input').first().inputValue()) && /Save just for Mary/.test(panel) && /Set just for Mary/.test(panel), panel.slice(0, 1200));
  await p.locator('.ob-panel').screenshot({ path: O + '/own-settings-editor.png' });
  await p.locator('.ob-panel-head').getByRole('button', { name: 'See it in the preview' }).click(); await wait(1500);
  const txt = await p.locator('.t-wrap').innerText();
  t('she sees her teaching assignment and the document to read', /Your teaching assignment/.test(txt) && /Lead the Open Session on 9 January/.test(txt) && /Open Session outline/.test(txt) && /Saturday Open Session with Mary/.test(txt), txt.slice(0, 900));
  await p.locator('.t-wrap').screenshot({ path: O + '/own-settings-teacher.png' });
  await p.setViewportSize({ width: 390, height: 900 }); await wait(400);
  t('no sideways scroll at phone width', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  t('no page errors', !errs.length, errs);
  await br.close();

  // Back to the program's settings; the assignment stays
  const r = await post(API, { action: 'offering', reset: true, email: T, name, offering: o.key, offerRaw: d2.data.offerRaw });
  t('back to the program’s settings', r.ok && /follows the settings/.test(r.message), r);
  const d3 = await until(async () => { const d = await get(q); const x = d.data.offerings.find(y => y.key === o.key); return x && !x.ownSet ? d : null; });
  const o3 = d3?.data.offerings.find(x => x.key === o.key);
  t('her own settings are gone, her assignment kept', !!o3 && o3.programName !== 'Saturday Open Session with Mary' && o3.assignment.summary === 'Lead the Open Session on 9 January', o3 && { p: o3.programName, a: o3.assignment });
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
