// Faculty from Programs (app/ops/programs/FacultyPicker.js, AskTeacher.js, lib/ops/teacherask.js): typing a name that isn't on
// the faculty asks for their email, adds them as a teacher and sends their onboarding email; ✉ on a chip sends a teacher's
// onboarding email (and refuses staff); "Send to the teacher to edit" emails the session's teacher a link that signs them in
// straight to that session, where they can change only its title and description; their save shows back in Programs as
// "edited". Run with MOCK_RESEND=1 (the mock records the emails). Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', M = 'http://localhost:4555', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const mail = async () => (await (await fetch(`${M}/resend/__log`)).json()).sent;
const logText = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
(async () => {
  await fetch(`${M}/resend/__reset`);
  const b = await chromium.launch();
  const open = async (c, vp = { width: 1360, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); if (c) await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const p = await open(cookie);
  await p.goto(U + '/ops/programs?program=wisdom'); await p.waitForSelector('.ol-sec');
  const lec = p.locator('.ol-item', { hasText: 'Abha Rajbhandari' }).first();
  await lec.locator('summary').click(); await lec.locator('.ol-session input').first().waitFor({ timeout: 15000 });

  // A new name: their email, added as a teacher, onboarding sent
  const fp = lec.locator('.ol-session .fp input'); await fp.fill('Priya Newname'); await fp.press('Enter');
  ck('a name not on the faculty asks for their email', await lec.locator('.fp-new').count() === 1);
  ck('…naming them', /Priya Newname/.test(await lec.locator('.fp-new').innerText()));
  await lec.locator('.fp-new input[type=email]').fill('not-an-email');
  await lec.getByRole('button', { name: 'Add and send onboarding email' }).click();
  await lec.locator('.fp-msg').waitFor();
  ck('a bad address is refused, nothing sent', /valid email/i.test(await lec.locator('.fp-msg').innerText()) && (await mail()).length === 0);
  await lec.locator('.fp-new input[type=email]').fill('priya@example.com');
  await lec.getByRole('button', { name: 'Add and send onboarding email' }).click();
  await p.waitForFunction(() => /added/.test(document.querySelector('.fp-msg')?.innerText || ''), null, { timeout: 20000 });
  let sent = await mail();
  ck('…added to the Team tab as a teacher', /WROTE .*Team.*priya@example.com.*teacher/.test(logText()));
  ck('…and their onboarding email went to them, signing in to /teach', sent.some(m => String(m.to).includes('priya@example.com') && /teach/.test(decodeURIComponent(m.html))));
  ck('the prompt goes away once they’re added', await lec.locator('.fp-new').count() === 0);
  // Take Priya back off, so the session stays Abha's
  await lec.getByRole('button', { name: 'Take Priya Newname off' }).click();

  // A name kept without an email: ✉ asks for it, then sets them up and sends the onboarding
  await fp.fill('Noemail Person'); await fp.press('Enter');
  await lec.getByRole('button', { name: 'Not now' }).click();
  await lec.getByRole('button', { name: 'Send Noemail Person their onboarding email' }).click();
  await lec.locator('.fp-new').waitFor({ timeout: 15000 });
  ck('✉ on a name with no email asks for the email', /no email address here yet/.test(await lec.locator('.fp-new').innerText()));
  await lec.locator('.fp-new input[type=email]').fill('noemail@example.com');
  await lec.getByRole('button', { name: 'Add and send onboarding email' }).click();
  await p.waitForFunction(() => /added/.test(document.querySelector('.fp-msg')?.innerText || ''), null, { timeout: 20000 });
  ck('…then sets them up and sends it', (await mail()).some(m => String(m.to).includes('noemail@example.com')) && /WROTE .*Team.*noemail@example.com/.test(logText()));
  await lec.getByRole('button', { name: 'Take Noemail Person off' }).click();

  // ✉ on a teacher's chip
  await lec.getByRole('button', { name: 'Send Abha Rajbhandari their onboarding email' }).click();
  await p.waitForFunction(() => /sent to Abha/i.test(document.querySelector('.fp-msg')?.innerText || ''), null, { timeout: 20000 });
  ck('✉ sends a teacher their onboarding email', (await mail()).some(m => String(m.to).includes('abha@example.com')));
  const staff = await p.evaluate(async () => (await fetch('/api/ops/faculty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'onboardName', name: 'Floss Harry' }) })).json());
  ck('…but not to staff', /staff/.test(staff.error || ''), JSON.stringify(staff));

  // Draft the description, then send it to the teacher
  await lec.locator('.ol-session label', { hasText: 'Description' }).locator('textarea').fill('A first draft of the lecture.');
  ck('the send button waits for the draft to be saved', await lec.getByRole('button', { name: 'Send to the teacher to edit' }).isDisabled());
  await lec.locator('.ol-session .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved/.test([...document.querySelectorAll('.ol-session .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
  await fetch(`${M}/resend/__reset`);
  await lec.getByRole('button', { name: 'Send to the teacher to edit' }).click();
  await lec.locator('textarea[aria-label="A note for the teacher"]').fill('Change anything you like.');
  await lec.getByRole('button', { name: 'Send', exact: true }).click();
  await p.waitForFunction(() => /Sent to Abha/.test(document.querySelector('.ask-t')?.innerText || ''), null, { timeout: 20000 });
  sent = await mail();
  const ask = sent.find(m => String(m.to).includes('abha@example.com'));
  ck('the teacher gets the draft, the note and a button', !!ask && /A first draft of the lecture/.test(ask.html) && /Change anything you like/.test(ask.html) && /Review and edit/.test(ask.html), ask?.subject);
  ck('only the teacher, not the course host', sent.length === 1);
  ck('Programs says it was sent', /Sent to Abha Rajbhandari on/.test(await lec.locator('.ask-t').innerText()));
  ck('the request is kept on its own tab', /WROTE .*Teacher Edit Requests/.test(logText()));

  // The teacher follows the link: signed in, straight to the session, title and description only
  const link = ask.html.match(/href="([^"]*verify\?token=[^"]*)"/)[1].replace(/&amp;/g, '&').replace(/^https?:\/\/[^/]+/, U);
  const t = await open(null); await t.goto(link); await t.waitForSelector('#modules .ol-session', { timeout: 20000 });
  ck('the link signs the teacher in and opens their session', /\/ops\/programs\//.test(t.url()));
  ck('…where they see the title and description, nothing else', await t.locator('#modules .ol-session textarea').count() === 1 && await t.locator('#modules .ol-session .fp').count() === 0 && await t.locator('#modules .ol-session input[type=date]').count() === 0);
  ck('…with our draft in the box', await t.locator('#modules .ol-session textarea').inputValue() === 'A first draft of the lecture.');
  await t.locator('#modules .ol-session textarea').fill('Abha’s own words for the lecture.');
  await t.locator('#modules .ol-session .bar .chip.primary').click();
  await t.waitForFunction(() => /Saved/.test(document.querySelector('#modules .ol-session .bar .hint')?.innerText || ''), null, { timeout: 20000 });
  ck('the teacher’s edit saves to the sheet', /WROTE .*Abha’s own words for the lecture/.test(logText()));
  // A teacher can't change anything but the title and description, nor sessions they don't teach
  const tc = as('abha@example.com');
  const tp = await open(tc); await tp.goto(U + '/ops');
  const eid = await t.locator('#modules .ol-session').getAttribute('data-id');
  const r1 = await tp.evaluate(async id => (await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, changes: { Time: '3am ET' }, before: {} }) })).status, eid);
  ck('a teacher can’t change the time', r1 === 403, r1);
  const r2 = await tp.evaluate(async () => (await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'E001', changes: { Summary: 'x' }, before: {} }) })).status);
  ck('…nor a session they don’t teach', r2 === 403, r2);
  const r3 = await tp.evaluate(async () => (await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ask', id: 'E001' }) })).status);
  ck('…nor send requests themselves', r3 === 403, r3);

  // Back in Programs: it says she edited it, and her words are in the box
  await p.reload(); await p.waitForSelector('.ol-sec');
  const lec2 = p.locator('.ol-item', { hasText: 'Abha Rajbhandari' }).first();
  await lec2.locator('summary').click(); await lec2.locator('.ask-t').waitFor({ timeout: 15000 });
  ck('Programs shows the teacher edited it', /Abha Rajbhandari edited it on/.test(await lec2.locator('.ask-t').innerText()));
  ck('…and her words are in the box', await lec2.locator('.ol-session label', { hasText: 'Description' }).locator('textarea').inputValue() === 'Abha’s own words for the lecture.');

  // A learning pathway's sessions have the button too
  const path0 = p.locator('.ol-group', { hasText: 'Learning pathways' }).locator('.ol-item').first();
  if (await path0.count()) { await path0.locator('summary').click(); await path0.locator('.ops-modules li').first().waitFor({ timeout: 15000 });
    ck('each pathway session has its own send button', await path0.locator('.ops-modules li .ask-t').count() === await path0.locator('.ops-modules li').count()); }

  // A one-session save now brings its Circle event along too (only when Circle is switched on: here it isn't, and says so)
  const kali = await p.evaluate(async () => (await fetch('/api/ops/program?series=ss-open-sessions')).json());
  const k0 = kali.sessions.at(-1);
  const cs = await p.evaluate(async s => (await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: s.id, changes: { Summary: 'A new description for Circle' }, before: { Summary: s.values.Summary } }) })).json(), k0);
  ck('a single session’s save follows Circle too', /Circle/.test(cs.message || ''), JSON.stringify(cs));

  // A session whose date the sheet holds as a number still shows, on its right day
  await p.goto(U + '/ops/programs?program=lrl&layout=list'); await p.waitForSelector('.pg-table');
  const nrow = p.locator('.pg-table tbody tr', { hasText: 'A Number for a Date' });
  const want = new Date(Date.now() + 75 * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  ck('a date stored as a number still shows, on its day', await nrow.count() === 1 && (await nrow.innerText()).includes(want), want);

  // Phone width: the new-faculty prompt fits
  const ph = await open(cookie, { width: 390, height: 800 }); await ph.goto(U + '/ops/programs?program=wisdom'); await ph.waitForSelector('.ol-sec');
  const l3 = ph.locator('.ol-item', { hasText: 'Abha Rajbhandari' }).first();
  await l3.locator('summary').click(); await l3.locator('.ol-session .fp input').waitFor({ timeout: 15000 });
  await l3.locator('.ol-session .fp input').fill('Somebody New'); await l3.locator('.ol-session .fp input').press('Enter');
  await l3.locator('.fp-new').waitFor();
  ck('phone width: no sideways scroll', await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  ck('no page errors', [p, t, tp, ph].every(x => !x.errs.length), [p, t, tp, ph].flatMap(x => x.errs).join(' | '));
  await b.close();
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
