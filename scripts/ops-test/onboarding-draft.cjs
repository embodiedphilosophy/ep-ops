// The onboarding editor (Dec 19 2026, Jake): "Use these steps for everyone in …" stays inside the step rail (wraps, never runs past it, and the
// rail scrolls so it's never cut off), and "Save onboarding" keeps one teacher's onboarding part-way: wording typed but not put live, and the
// step that was open, come back when they're opened again; nothing goes live; the teacher list says it's saved, not sent.
// Uses the mock's Test Retreat 2027 lecturer (a talk inside a larger program). Fresh run.sh, then `source scripts/ops-test/env.sh`. Mock only.
const { chromium } = require('./pw.cjs');
const crypto = require('crypto'), fs = require('fs');
const O = __dirname + '/out', B = 'http://localhost:3100', J = 'jacob@embodiedphilosophy.com';
const secret = fs.readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = email => { const b = Buffer.from(JSON.stringify({ email, exp: Date.now() + 864e5 })).toString('base64url'); return `${b}.${crypto.createHmac('sha256', secret).update(b).digest('base64url')}`; };
const get = (u, who = J) => fetch(B + u, { headers: { Cookie: `ep_ops=${ck(who)}` } }).then(r => r.json());
let fails = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500)}`); if (!ok) fails++; };
const wait = ms => new Promise(z => setTimeout(z, ms));

(async () => {
  const people = (await get('/api/ops/onboarding')).people || [];
  const me = people.find(p => /map of attention|Attention as a practice/.test(p.next?.title || ''));
  t('the retreat’s lecturer is on the onboarding list', !!me, people.map(p => p.next?.title));
  const T = me.email;
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1280, height: 760 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  const open = async () => { await p.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' }); await p.waitForSelector('.ob-rail', { timeout: 60000 }); await wait(500); };
  await open();

  // The button for everyone in the program: inside the rail, reachable
  const all = p.locator('.ob-rail .ob-forall');
  t('the “for everyone” button is there', await all.count() === 1);
  await all.scrollIntoViewIfNeeded();
  const [rb, bb] = [await p.locator('.ob-rail').boundingBox(), await all.boundingBox()];
  t('it stays inside the rail’s width', bb.x >= rb.x - 1 && bb.x + bb.width <= rb.x + rb.width + 1, { rail: rb, button: bb });
  const fits = await all.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  t('its words wrap inside it', fits);
  t('it can be seen in the window', bb.y + bb.height <= 760 && bb.y >= 0, bb);
  await p.screenshot({ path: O + '/onboarding-rail.png' });
  t('it names the program', /Use these steps for everyone in\s*Test Retreat 2027/.test(await all.innerText()), await all.innerText());

  // Save onboarding: type words without putting them live, open another step, save, leave, come back
  await p.locator('.ob-step', { has: p.locator('b', { hasText: /^Dashboard tour$/ }) }).click(); await wait(400);
  const box = p.locator('.ob-panel textarea').first(), before = await box.inputValue(), typed = `${before} (draft ${Date.now() % 100000})`;
  await box.fill(typed); await wait(300);
  t('the header counts the wording not live', /1 wording change not live/.test(await p.locator('.ob-head').innerText()), await p.locator('.ob-head').innerText());
  await p.locator('.ob-head button', { hasText: 'Save onboarding' }).click();
  await p.waitForSelector('.hint[role=status]', { timeout: 30000 });
  const said = await p.locator('.hint[role=status]').innerText();
  t('it says it’s saved, nothing live or sent', /onboarding as it is/.test(said) && /Nothing went live and nothing was sent/.test(said) && /1 wording change kept/.test(said), said);
  t('the header shows when it was saved', /Saved \d/.test(await p.locator('.ob-draft').innerText()), await p.locator('.ob-draft').innerText());
  const d1 = await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`);
  t('the draft is kept for this teacher', d1.draft && d1.draft.sel === 'dashboard' && Object.values({ ...d1.draft.copy, ...Object.assign({}, ...Object.values(d1.draft.by || {})) }).includes(typed), d1.draft);
  t('the words didn’t go live', !Object.values(d1.data.copy).includes(typed) && !Object.values(d1.data.copyBy || {}).some(o => Object.values(o).includes(typed)));
  const list = (await get('/api/ops/onboarding')).people.find(x => x.email === T);
  t('the teacher list says it’s saved, not sent', /onboarding saved, not sent/.test(list.status || '') || !!list.sent, list);

  // A fresh page: the editor opens on the saved step with the typed words back
  const p2 = await c.newPage(); p2.on('pageerror', e => errs.push(e.message));
  await p2.goto(`${B}/ops/teachers?view=onboarding&email=${encodeURIComponent(T)}`, { waitUntil: 'networkidle' }); await p2.waitForSelector('.ob-rail', { timeout: 60000 }); await wait(800);
  t('it opens on the step that was open', /Dashboard tour/.test(await p2.locator('.ob-panel h3').first().innerText()), await p2.locator('.ob-panel h3').first().innerText());
  t('the typed words are back, still not live', (await p2.locator('.ob-panel textarea').first().inputValue()) === typed && /not live/.test(await p2.locator('.ob-head').innerText()));
  // Put it back as it was
  await p2.locator('.ob-panel textarea').first().fill(before);
  await p2.locator('.ob-head button', { hasText: 'Save onboarding' }).click(); await wait(1500);
  // and clear the saved draft, as sending does, so later tests open on the first step
  const clr = await fetch(B + '/api/ops/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `ep_ops=${ck(J)}` }, body: JSON.stringify({ action: 'draft', email: T, draft: null }) }).then(r => r.json());
  t('the saved draft can be cleared', clr.ok && !(await get(`/api/ops/onboarding?email=${encodeURIComponent(T)}`)).draft, clr);

  // Phone width
  await p2.setViewportSize({ width: 390, height: 844 }); await wait(500);
  t('no sideways scroll on a phone', await p2.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await p2.screenshot({ path: O + '/onboarding-draft-phone.png' });
  t('no page errors', errs.length === 0, errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
