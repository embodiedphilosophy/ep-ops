// Program page › Overview › Links: add a Zoom link right there, change it, and "Send teachers the link" (only that session's
// Teacher/Host Emails get it). Needs a fresh run with the mail recorder: MOCK_RESEND=1 bash scripts/ops-test/run.sh
// Writes go to the mock: check out/mock.log. A teacher sees the link but no box.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
let fails = 0; const ck = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails++; };
const LINK = 'https://us02web.zoom.us/j/89998887776?pwd=abc', LINK2 = 'https://us02web.zoom.us/j/81112223334';
(async () => {
  const b = await chromium.launch();
  const open = async (c, vp = { width: 1360, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.dialogs = []; p.on('dialog', d => { p.dialogs.push(d.message()); d.accept(); }); return p; };
  const p = await open(cookie);
  const href = '/ops/programs/' + new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) + '-wsml'; // the mock's Monthly Lecture today, no link yet
  await p.goto(U + href.split('?')[0]);
  const links = p.locator('section[aria-label="Links"]');
  ck('a session with no link shows the paste box', await links.locator('input[aria-label="Zoom link"]').count() === 1);
  await links.locator('input[aria-label="Zoom link"]').fill('not a link');
  await links.getByRole('button', { name: 'Save' }).click();
  await p.waitForTimeout(300);
  ck('a non-link is refused', /full link/.test(await links.innerText()));
  await links.locator('input[aria-label="Zoom link"]').fill(LINK);
  await links.getByRole('button', { name: 'Save' }).click();
  await links.getByText('Saved.').waitFor({ timeout: 15000 });
  await p.waitForTimeout(1500);
  const log = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
  ck('saving writes the Zoom Link field to the sheet (mock)', log().includes(LINK));
  await p.reload();
  ck('after reload the link shows with Change', (await links.locator(`a[href="${LINK}"]`).count()) === 1 && (await links.getByRole('button', { name: 'Change' }).count()) === 1);
  ck('no Send button when the session has no teacher emails', (await links.getByRole('button', { name: 'Send teachers the link' }).count()) === 0);
  // A session with a link and a teacher email (the mock's SS session, three days ahead): send, then change
  const d3 = new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  await p.goto(`${U}/ops/programs/${d3}-ss`);
  await links.getByRole('button', { name: 'Send teachers the link' }).click();
  const mail = links.locator('form[aria-label="Email to the teachers"]');
  await mail.waitFor({ timeout: 15000 });
  ck('the email opens first, naming who gets it', /To .+@.+\(nobody else\)/.test(await mail.innerText()));
  await p.screenshot({ path: path.join(__dirname, 'out/zoom-email.png') });
  const box = await mail.boundingBox(); ck('the email opens as a wide pop-up', box.width >= 560 && (await mail.locator('input').boundingBox()).height < 60);
  ck('the message starts from the standard wording with the link', /Here is the Zoom link/.test(await mail.locator('textarea').inputValue()) && (await mail.locator('textarea').inputValue()).includes('zoom.us'));
  await mail.locator('input').fill('Tonight: your link');
  await mail.locator('textarea').fill('Hi {first name},\n\nEdited words here. https://us02web.zoom.us/j/81234567890');
  await mail.getByRole('button', { name: /^Send to/ }).click();
  await links.getByText(/^Sent to/).waitFor({ timeout: 15000 });
  const mails = await (await p.request.get('http://localhost:4555/resend/__log').catch(() => null))?.json().catch(() => null);
  if (mails) { const last = (mails.sent || mails).slice(-1)[0] || {}; ck('the edited subject and words were sent, with the first name filled in', /Tonight: your link/.test(JSON.stringify(last)) && /Edited words here/.test(JSON.stringify(last)) && /(Hi Jacob|Hello),/.test(JSON.stringify(last)) && !/first name/.test(JSON.stringify(last))); console.log('   sent:', JSON.stringify(last).slice(0, 300)); }
  const shown = await links.getByText(/^Sent to/).innerText();
  ck('it went to that session’s Teacher/Host Emails only', /Sent to [^,]+@[^,]+\.$/.test(shown));
  console.log('  ', shown);
  ck('the send is in the Change Log', /Teacher reminders.*link sent by hand/.test(log()));
  await links.getByRole('button', { name: 'Change' }).click();
  await links.locator('input[aria-label="Zoom link"]').fill(LINK2);
  await links.getByRole('button', { name: 'Save' }).click();
  await links.getByText('Saved.').waitFor({ timeout: 15000 });
  await p.waitForTimeout(1000);
  ck('changing the link saves the new one', log().includes(LINK2));
  // The API: no link yet → refused, nothing sent
  const r0 = await p.request.post(`${U}/api/ops/teacher-reminder`, { data: { id: 'nope' } });
  ck('an unknown session is refused', r0.status() === 400);
  // Phone width
  const ph = await open(cookie, { width: 390, height: 844 });
  await ph.goto(U + href.split('?')[0]);
  ck('no sideways scroll at phone width', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  // A teacher sees no box
  const t = await open(as('abha@example.com'));
  await t.goto(U + href.split('?')[0]);
  ck('a teacher sees no paste box', await t.locator('input[aria-label="Zoom link"]').count() === 0);
  ck('no page errors', ![p, ph, t].some(x => x.errs.length));
  // The API refuses non-editors
  const r = await t.request.post(`${U}/api/ops/teacher-reminder`, { data: { id: 'E001' } });
  ck('a teacher can’t send', r.status() === 403 || r.status() === 401);
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
