// The one-hour email pop-up (Programs › Sessions › "Set up"; app/ops/programs/HourDialog.js → reminders hour-draft / hour-preview /
// hour-approve). The email is laid out like EP's hand-made reminders (lib/ops/hourtree.js; the Practicum starting version for
// practicums): every part editable, the preview being the real email; the session's start time can be changed (and is saved on the session);
// the send time follows it (an hour before) and can be changed by hand; a send time after the start is refused; "Approve and
// schedule" makes the email in Kit (mock) WITH its send time, so it's scheduled, and Ops shows it as Scheduled; the bulk button
// walks the missing ones one by one with Skip. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const log = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const api = (body) => p.evaluate(async b => { const r = await fetch('/api/ops/email/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; }, body);
  await p.goto(U + '/ops');
  // The Sunday Practicum rule gets an audience (as in Settings › Student reminders)
  await p.evaluate(() => fetch('/api/ops/email/reminders')); // makes the Reminder Rules tab in the mock
  const saved = await api({ action: 'save', id: 'R004', changes: { name: 'Sunday Practicum', title_match: 'practicum', sends: '60m', audience: { include: [{ type: 'tag', id: '2', name: 'Member: Wisdom School' }], exclude: [] }, enabled: true } });
  ck('the rule has an audience and is on', saved.status === 200, JSON.stringify(saved));

  await p.goto(U + '/ops/programs/P-su-practicum');
  await p.waitForFunction(() => [...document.querySelectorAll('.ops-modules .pg-hour')].some(x => /Set up/.test(x.innerText)), null, { timeout: 20000 });
  ck('each coming session offers "Set up"', await p.locator('.ops-modules .pg-hour button', { hasText: 'Set up' }).count() === 3);
  await p.locator('.ops-modules .pg-hour button', { hasText: 'Set up' }).first().click();
  const dlg = p.locator('form[aria-label="One-hour email"]');
  await dlg.locator('input[aria-label="Session start time, Eastern"]').waitFor({ timeout: 15000 });
  ck('the pop-up opens with the rule’s wording', (await dlg.getByRole('textbox', { name: 'Subject', exact: true }).inputValue()).includes('{title}'));
  ck('it shows who gets it', /Member: Wisdom School/.test(await dlg.innerText()));
  ck('the session’s start time is filled in', await dlg.locator('input[aria-label="Session start time, Eastern"]').inputValue() === '10:00');
  ck('the send time is worked out: an hour before', await dlg.locator('input[aria-label="Send time, Eastern"]').inputValue() === '09:00');
  // Change the session time: the send time follows
  await dlg.locator('input[aria-label="Session start time, Eastern"]').fill('11:30');
  ck('a new start time moves the send time with it', await dlg.locator('input[aria-label="Send time, Eastern"]').inputValue() === '10:30');
  ck('and says the new time will be saved on the session', /saved on the session/.test(await dlg.innerText()));
  // A send time after the start is refused
  await dlg.locator('input[aria-label="Send time, Eastern"]').fill('12:00');
  ck('a send time after the start is refused', /before the session starts/.test(await dlg.innerText()) && await dlg.getByRole('button', { name: 'Approve and schedule' }).isDisabled());
  await dlg.locator('input[aria-label="Send time, Eastern"]').fill('10:45');
  ck('the Practicum starting version: its checklist and the Zoom room button', /Teacher Formation Manual/.test(await dlg.locator('label', { hasText: 'Before we start' }).locator('textarea').inputValue()) && await dlg.getByRole('textbox', { name: 'Button', exact: true }).inputValue() === 'Join the Zoom room →');
  await dlg.locator('label', { hasText: 'Opening paragraph' }).locator('textarea').fill('{Day’s} practicum, **{title}**, begins at {time} ET / {uk} UK. Bring a notebook.');
  const doc = async () => p.evaluate(() => document.querySelector('.hd-preview iframe')?.getAttribute('srcdoc') || '');
  await p.waitForFunction(() => /Bring a notebook/.test(document.querySelector('.hd-preview iframe')?.getAttribute('srcdoc') || ''), null, { timeout: 15000 });
  const html = await doc();
  ck('the preview is the real email, words filled in (11:30 a.m. ET and the UK time)', /<strong>Practicum \d<\/strong>, begins at 11:30 a\.m\. ET \/ 4:30 p\.m\. UK\. Bring a notebook/.test(html), html.match(/begins at[^<]{0,80}/)?.[0]);
  ck('the preview has the logo, the button, the meeting ID, the checklist, the signature and the footer', /sNy6tXg8PBU4u8j7rBoKXX/.test(html) && /Join the Zoom room/.test(html) && /Meeting ID: 800 0000 0001/.test(html) && /Before we start/.test(html) && /Jacob Kyle/.test(html) && /interdisciplinary, contemplative education/.test(html));
  ck('the inbox line shows the subject and preview text', /We begin in (45 minutes|one hour): Practicum \d/.test(await dlg.locator('.hd-inbox').innerText()), await dlg.locator('.hd-inbox').innerText());
  const date = await dlg.locator('input[aria-label="Send date, Eastern"]').inputValue();
  await dlg.getByRole('button', { name: 'Approve and schedule' }).click();
  await dlg.waitFor({ state: 'detached', timeout: 20000 });
  const made = log().split('\n').filter(l => l.startsWith('KIT DRAFT CREATED') && /Reminder · Sunday Practicum/.test(l));
  const sendAt = (made[0] || '').split('| send_at ').pop().trim();
  ck('one email made in Kit', made.length === 1, made.join(' / '));
  ck('…with its send time, so it is scheduled (10:45 ET on the session day)', sendAt && new Date(sendAt).toLocaleString('en-CA', { timeZone: 'America/New_York', hour12: false }).startsWith(`${date}, 10:45`), sendAt);
  const kitId = (made[0] || '').match(/KIT DRAFT CREATED (\d+)/)?.[1];
  const kb = await (await fetch(`${process.env.M || 'http://localhost:4555'}/kit/v4/broadcasts/${kitId}`)).json().catch(() => ({}));
  const tree = JSON.stringify(kb.broadcast?.content_tree || []);
  ck('Kit gets editable blocks, laid out like the hand-made reminders', /"type":"row"/.test(tree) && /Bring a notebook/.test(tree) && /Join the Zoom room/.test(tree) && /subscriber.first_name/.test(tree) && kb.broadcast?.email_template_id === 5602939, tree.slice(0, 200));
  ck('with the subject and preview text', /^We begin in 45 minutes: Practicum \d$/.test(kb.broadcast?.subject || '') && /Your Zoom link is inside/.test(kb.broadcast?.preview_text || ''), `${kb.broadcast?.subject} | ${kb.broadcast?.preview_text}`);
  ck('the new start time was saved on the session (Master Schedule › Time)', /WROTE .*Schedule.*11:30am ET/.test(log()));
  await p.waitForFunction(() => /Scheduled/.test(document.querySelector('.ops-modules .pg-hour')?.innerText || ''), null, { timeout: 20000 });
  ck('Ops shows it as Scheduled, with its time', /Scheduled\s+10:45/.test(await p.locator('.ops-modules .pg-hour').first().innerText()), await p.locator('.ops-modules .pg-hour').first().innerText());
  ck('the message says what was scheduled', /scheduled in Kit for/.test(await p.locator('.pg-hour-bar').innerText().catch(() => '')));
  // Asking again for the same session is refused (already in Kit)
  const ids = await p.evaluate(async () => (await (await fetch('/api/ops/program?series=su-practicum')).json()).sessions.map(s => s.id));
  const again = await api({ action: 'hour-draft', id: ids[0] });
  ck('the same session can’t get a second one', again.status === 400 && /already in Kit/.test(again.error), JSON.stringify(again));

  // The bulk button walks the rest one by one
  await p.getByRole('button', { name: /Set up the 2 missing/ }).click();
  await dlg.locator('input[aria-label="Session start time, Eastern"]').waitFor({ timeout: 15000 });
  ck('the bulk button opens them one by one', /1 of 2/.test(await dlg.locator('h2').innerText()));
  await dlg.getByRole('button', { name: 'Skip this one' }).click();
  await p.waitForFunction(() => /2 of 2/.test(document.querySelector('form[aria-label="One-hour email"] h2')?.innerText || ''), null, { timeout: 15000 });
  ck('Skip goes to the next', true);
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  ck('nothing more was made', log().split('\n').filter(l => l.startsWith('KIT DRAFT CREATED') && /Reminder · Sunday Practicum/.test(l)).length === 1);
  // Phone
  await p.setViewportSize({ width: 390, height: 800 });
  await p.locator('.ops-modules .pg-hour button', { hasText: 'Set up' }).first().click();
  await dlg.locator('input[aria-label="Session start time, Eastern"]').waitFor({ timeout: 15000 });
  ck('phone: the pop-up fits', await p.evaluate(() => { const r = document.querySelector('form[aria-label="One-hour email"]').getBoundingClientRect(); return r.width <= innerWidth && r.left >= 0; }));
  await p.screenshot({ path: path.join(__dirname, 'out/hour-dialog-phone.png') });
  ck('no page errors', !errs.length, errs.join());
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
