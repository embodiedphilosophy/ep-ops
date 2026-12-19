// The onboarding editor's Teaching space (Dec 19 2026, Jake): the Zoom link added or changed right there (saved on every coming session of the
// program that used the old link), and the Circle "How to teach" cards following what the teacher owes: no readings card when readings are
// unticked, no slides card when slide PDFs are, no Circle words at all with no Circle space. The teacher's own onboarding follows the same rule.
// Uses the mock's Test Retreat 2027 lecturer (as onboarding-session.cjs). Fresh run.sh, then `source scripts/ops-test/env.sh`. Mock only.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = J) => fetch(B + u, { headers: { Cookie: `ep_ops=${ck(who)}` } }).then(r => r.json());
const post = (u, body, who = J) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(who)}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));
const until = async (f, n = 20) => { let v; for (let i = 0; i < n; i++) { v = await f(); if (v) return v; await wait(3000); } return v; };

(async () => {
  const people = (await get('/api/ops/onboarding')).people || [];
  const me = people.find(p => /map of attention|Attention as a practice/.test(p.next?.title || ''));
  t('the retreat’s lecturer is on the onboarding list', !!me, people.map(p => p.next?.title));
  // The cards: a teacher whose track asks for readings and slides (the mock's Sādhana School); the Zoom link: the retreat's lecturer
  let T = '', o = null;
  for (const x of people) { const d = (await get(`/api/ops/onboarding?email=${encodeURIComponent(x.email)}`)).data;
    const f = (d?.offerings || []).find(y => ['readings', 'slides'].every(k => (y.allDeliverables || []).some(z => z.kind === k)));
    if (f) { T = x.email; o = f; break; } }
  const mine = d => d.offerings.find(x => x.key === o.key);
  t('a teacher who owes readings and slides is on the list', !!o);
  const data = async (who = T) => (await get(`/api/ops/onboarding?email=${encodeURIComponent(who)}`)).data;
  const all0 = (await data()).offerings;
  const owed = kind => (o.allDeliverables || []).filter(d => d.kind === kind).map(d => d.task);
  t('the track asks for readings and slides', owed('readings').length > 0 && owed('slides').length > 0, (o.allDeliverables || []).map(d => d.kind));
  // The same settings on every offering this teacher has (the step's words follow all of them together); kinds: what they don't owe
  const setup = async (circle, kinds) => { let ok = true;
    for (const x of all0) { const r = await post('/api/ops/onboarding', { action: 'offering', email: T, offering: x.key, program: '', page_url: '', zoom: true, circle,
      drop: (x.allDeliverables || []).filter(d => kinds.includes(d.kind)).map(d => d.task), mode: x.mode || 'course', titles: (x.titleOptions || []).join('\n'), before: {} }); ok = ok && r.ok; }
    return { ok }; };

  // Circle on, readings and slide PDFs unticked
  const s1 = await setup(true, ['readings', 'slides']);
  t('Circle on, readings and slides taken out', s1.ok, s1);
  await until(async () => { const d = await data(); return d.offerings.every(x => x.circle && !x.deliverables.some(y => y.kind === 'readings')) ? d : null; });

  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  const openSpace = async (who = T) => {
    await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(who)}`, { waitUntil: 'networkidle' });
    await p.waitForSelector('.ob-rail', { timeout: 60000 });
    await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Teaching space$/ }) }).click(); await wait(500);
    return p.locator('.ob-panel').innerText();
  };
  let sp = await openSpace();
  t('the Circle words are there, with the live-sessions card', /Card 2: heading/.test(sp) && /Card 4: heading/.test(sp), sp.slice(0, 600));
  t('no readings card and no slides card', !/Card 1: heading/.test(sp) && !/Card 3: heading/.test(sp));
  t('it says why they’re not shown', /readings card \(they don’t owe readings\)/.test(sp) && /slides card \(they don’t owe slides\)/.test(sp), sp.slice(-500));

  // The Zoom link: shown, changed in place, saved on the program's sessions
  const NEWZ = `https://us02web.zoom.us/j/9${String(Date.now()).slice(-10)}`;
  sp = await openSpace(me.email);
  const old = (await data(me.email)).offerings[0].sessions[0].zoom_link;
  t('the offering’s Zoom link is shown', !!old && (await p.locator('.ob-zoom a').innerText()) === old, old);
  await p.locator('.ob-zoom button', { hasText: 'Change' }).click();
  await p.locator('.ob-zoom input').fill(NEWZ);
  await p.locator('.ob-zoom button', { hasText: 'Save link' }).click();
  const after = await until(async () => { const d = await data(me.email); return d.offerings[0].sessions[0].zoom_link === NEWZ ? d : null; }, 10);
  t('the new Zoom link is saved on their session', !!after, (await data(me.email)).offerings[0].sessions);
  t('the editor shows the new link', new RegExp(NEWZ.split('/').pop()).test(await p.locator('.ob-zoom').innerText()), await p.locator('.ob-zoom').innerText());
  const mails = (await post('/api/ops/onboarding', { action: 'mails', email: me.email, name: 'Sam Speaker' })).mails || [];
  t('their reminder emails carry the new link', new RegExp(NEWZ.split('/').pop()).test(mails.find(m => m.key === 'remind--1')?.html || ''));

  // Their own onboarding (Preview): Circle cards without readings and slides
  await openSpace();
  await p.locator('.ob-views button', { hasText: 'Preview' }).click();
  await p.locator('.ob-pv button', { hasText: 'Their onboarding' }).click();
  await p.waitForSelector('.ob-frame .t-rail', { timeout: 30000 });
  await p.locator('.ob-frame .t-rail button', { hasText: 'Teaching space' }).click(); await wait(500);
  const seen = await p.locator('.ob-frame').innerText();
  t('the teacher sees how to teach in Circle, without the readings or slides cards', /How to teach in Circle/.test(seen) && !/Post your readings/.test(seen) && !/Send your slides as a PDF/.test(seen), seen.slice(0, 800));
  await p.screenshot({ path: O + '/onboarding-space-cards.png' });

  // Circle off: no Circle words at all
  await setup(false, ['readings', 'slides']);
  await until(async () => (await data()).offerings.every(x => !x.circle));
  sp = await openSpace();
  t('with no Circle space, the Circle words aren’t shown', !/Card 2: heading/.test(sp) && /Circle section \(no Circle space for them\)/.test(sp), sp.slice(-500));
  t('the Zoom words still are', /Zoom: heading/.test(sp));

  // Readings owed again: the readings card comes back (Circle on)
  await setup(true, ['slides']);
  await until(async () => { const d = await data(); return mine(d).circle && mine(d).deliverables.some(x => x.kind === 'readings') && !d.offerings.some(x => x.deliverables.some(y => y.kind === 'slides')) ? d : null; });
  sp = await openSpace();
  t('owing readings again brings the readings card back, slides stay out', /Card 1: heading/.test(sp) && !/Card 3: heading/.test(sp));

  // Phone width
  await p.setViewportSize({ width: 390, height: 844 }); await wait(500);
  t('no sideways scroll on a phone', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  t('no page errors', errs.length === 0, errs);
  // Back as it was
  for (const x of all0) await post('/api/ops/onboarding', { action: 'offering', email: T, offering: x.key, program: x.programName || '', page_url: x.pageUrl || '', zoom: x.zoom !== false, circle: !!x.circle, drop: x.dropped || [], mode: x.mode || 'course', titles: (x.titleOptions || []).join('\n'), before: {} });
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
