// The onboarding editor, per offering (Dec 18 2026): the program name they see, a page the offering already has (course page steps skipped,
// the link shown), Circle off (they teach on Zoom), what they owe (untick to take out), words for one offering only, and every email they'll
// get after onboarding (editable, used by the reminders). Fresh run.sh, then `source scripts/ops-test/env.sh`. Mock only.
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
  // The rule for the reminder words (pure)
  const { reminderEmail, slidesEmail } = await import('../../lib/ops/teacherreminder.js');
  const { DEFAULTS, copyFor, offeringScope } = await import('../../lib/teachcopy-defaults.js');
  const ev = { id: 'x', title: 'Patañjali’s map of the mind', date: '2027-01-01', time: '9am ET', zoom: '' };
  const def = reminderEmail({ ev, when: 'tomorrow', p: { name: 'Edwin Bryant', role: 'teaching' }, link: 'https://zoom.us/j/1', tasks: [], base: 'https://ops.x' });
  t('the default reminder reads as before', def.subject === 'Reminder: you’re teaching Patañjali’s map of the mind tomorrow' && /Hi Edwin, a reminder that you’re teaching Patañjali’s map of the mind on Fri, Jan 1 at 9am ET\./.test(def.html.replace(/&#39;|&rsquo;/g, '’')), def);
  const mine = reminderEmail({ ev, when: 'tomorrow', p: { name: 'Edwin Bryant', role: 'teaching' }, link: 'https://zoom.us/j/1', tasks: [], base: 'https://ops.x', words: copyFor(DEFAULTS, { 'o-e207': { remind_subject: 'See you {when}, {first}', remind_body: 'Dear {first}, just join on Zoom {on}.' } }, ['seasonal', offeringScope('E207')]) });
  t('an offering’s own reminder words are used, with the Zoom link added', mine.subject === 'See you tomorrow, Edwin' && /Dear Edwin, just join on Zoom on Fri, Jan 1 at 9am ET\./.test(mine.html) && /zoom\.us\/j\/1/.test(mine.html), mine);
  t('the slides request uses its words', /Your slides from Patañjali/.test(slidesEmail({ ev, name: 'Edwin Bryant' }).subject));

  // The offering's settings
  const d0 = await get(`/api/ops/onboarding?email=${T}`), o = d0.data.offerings[0];
  t('the offering lists everything it could ask for', Array.isArray(o.allDeliverables) && o.allDeliverables.length >= 1 && o.circleTrack === true, o);
  const task = o.allDeliverables[0].task, URL = 'https://www.embodiedphilosophy.com/lp/meditation-resolution';
  t('a link that isn’t a web address is refused', (await post('/api/ops/onboarding', { action: 'offering', email: T, offering: o.key, page_url: 'not a link' })).status === 400);
  t('someone who can’t edit is refused', (await post('/api/ops/onboarding', { action: 'offering', email: T, offering: o.key, program: 'X' }, 'ichha@example.com')).status === 403);
  const s1 = await post('/api/ops/onboarding', { action: 'offering', email: T, offering: o.key, program: 'Special Events', page_url: URL, circle: false, drop: [task], before: {} });
  t('saved for the offering', s1.ok, s1);
  const d1 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${T}`); return d.data.offerings[0].pageUrl ? d : null; });
  const o1 = d1?.data.offerings[0] || {};
  t('it reads back: program, page, Circle off, taken out', o1.programName === 'Special Events' && o1.pageUrl === URL && o1.circle === false && o1.dropped.includes(task) && !o1.deliverables.some(x => x.task === task), o1);
  t('the checks say so', d1.checks.some(c => /no Circle space; they teach on Zoom/.test(c[1])) && d1.checks.some(c => /course page steps are skipped/.test(c[1])));

  // In the browser
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', x => x.accept());
  const view = async v => { await p.locator('.ob-views button', { hasText: v }).click(); await p.waitForSelector(v === 'Preview' ? '.ob-frame .t-h1' : '.ob-rail', { timeout: 60000 }); };
  const step = async name => { await p.locator('.ob-step', { has: p.locator('b', { hasText: new RegExp(`^${name}$`) }) }).click(); await wait(300); };
  await p.goto(`${B}/ops/teachers?view=onboarding&email=${T}`, { waitUntil: 'networkidle' }); await p.waitForSelector('.ob-rail', { timeout: 60000 });
  await view('Preview');
  const first = await p.locator('.ob-frame .t-card').first().innerText();
  t('the preview shows the program name, nothing to send, and the page link', /Special Events/.test(first) && /Nothing to send us ahead of time/.test(first) && /lp\/meditation-resolution/.test(first), first);
  await view('Editor'); await step('Welcome');
  t('the Welcome step shows the offering’s program and what they owe', await p.locator('.ob-panel .ob-setup').count() >= 1 && (await p.locator('.ob-panel .ob-setup').first().locator('input[type=checkbox]').count()) >= 1);
  await step('Teaching space');
  t('Teaching space shows the offering’s Circle space switched off, its Zoom link on', !(await p.locator('.ob-panel .ob-setup', { hasText: o.title }).locator('label', { hasText: 'A Circle space' }).locator('input').isChecked())
    && await p.locator('.ob-panel .ob-setup', { hasText: o.title }).locator('label', { hasText: 'Their Zoom link' }).locator('input').isChecked());
  await step('Their course page');
  t('the course page step shows the page link setting', /It has a page already/.test(await p.locator('.ob-panel').innerText()));
  // Words for this offering only
  await step('Welcome');
  const ws = p.locator('.ob-panel > section.ob-card', { hasText: 'The words on this step' });
  await ws.locator('.ob-scope button', { hasText: o.title }).click();
  const box = ws.locator('.ob-f', { hasText: 'Introduction' }).locator('textarea').first();
  await box.fill('For this offering only: just join us on Zoom.');
  await view('Preview');
  t('typed words show in the preview before saving', /For this offering only/.test(await p.locator('.ob-frame').innerText()));
  await view('Editor'); await step('Welcome');
  await p.locator('.ob-panel').getByRole('button', { name: `Save for ${o.title}` }).click(); await wait(2000);
  const d2 = await until(async () => { const d = await get(`/api/ops/onboarding?email=${T}`); return d.data.copyBy?.[o.oscope]?.welcome_lede ? d : null; });
  t('saved for the offering only', d2?.data.copyBy[o.oscope].welcome_lede === 'For this offering only: just join us on Zoom.' && d2.data.copy.welcome_lede !== 'For this offering only: just join us on Zoom.', d2?.data.copyBy);
  // The emails
  await step('Emails after onboarding');
  const mails = await p.locator('.ob-panel').innerText();
  t('the emails they’ll get are editable', ['Welcome email', 'Session reminders'].every(x => mails.includes(x)), mails.slice(0, 300));
  t('… and only those: no slides request when nothing asks for slides, no agreement email for staff', !/Slides request \(the day after\): subject/.test(mails) && !/Signed agreement email: subject/.test(mails) && /Not sent to them, so not shown: the slides request/.test(mails), mails.slice(0, 500));
  await p.screenshot({ path: O + '/onboarding-offering.png', fullPage: false });
  t('no page errors', !errs.length, errs);
  const m = await b.newContext({ viewport: { width: 390, height: 900 } }); await m.addCookies([{ name: 'ep_ops', value: ck(J), domain: 'localhost', path: '/' }]);
  const q = await m.newPage(); await q.goto(`${B}/ops/teachers?view=onboarding&email=${T}`, { waitUntil: 'networkidle' }); await q.waitForSelector('.ob-rail', { timeout: 60000 });
  t('phone: no sideways scroll', await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await b.close(); console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
