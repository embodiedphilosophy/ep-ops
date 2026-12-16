// Program Design › Teacher Outreach as the hub: invite from Program Design › Step 3, the teacher says yes, and their thread shows the onboarding
// steps and the planned (unsent) reminders. Nothing is emailed (no RESEND_API_KEY). Fresh run.sh. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Design a new program' }).click();
  await p.fill('#pg-name', "The Yoga Teacher's Toolkit"); await p.selectOption('#pg-track', 'EVENT');
  await p.fill('#pg-start', '2027-04-12'); await p.fill('#pg-count', '3');
  await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
  await p.getByRole('button', { name: /^Add 3 sessions/ }).click();
  await p.waitForURL(/\/ops\/programs\/P-/, { timeout: 60000 });
  const url = p.url().split('?')[0];
  await p.goto(url + '?step=1', { waitUntil: 'networkidle' });
  await p.fill('#pf-short', 'Six workshops on anatomy and sequencing.'); await p.locator('#pf-short').blur();
  await p.getByRole('button', { name: 'Pay what you can' }).click(); await p.getByRole('button', { name: 'Self-paced' }).click();
  await p.getByRole('button', { name: 'Sādhana School' }).click(); await p.waitForTimeout(800);
  await p.goto(url + '?step=3', { waitUntil: 'networkidle' });
  await p.locator('a', { hasText: /^Invite a teacher$/ }).click();
  await p.waitForSelector('#iv-name');
  await p.fill('#iv-name', 'Maya Lindqvist'); await p.fill('#iv-email', 'maya@example.com'); await p.selectOption('#iv-kind', 'Course'); await p.fill('#iv-fee', '300');
  await p.locator('button', { hasText: 'Send invitation' }).click();
  await p.waitForSelector('text=Invitation made', { timeout: 20000 });
  const link = await p.locator('.ops-edit input[readonly]').inputValue();
  const t = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await t.goto(link.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: 'networkidle' });
  const sign = t.locator('#sig-name');
  if (await sign.count() === 0) await t.locator('button', { hasText: /Yes|accept|teach/i }).first().click().catch(() => {});
  await t.fill('#sig-name', 'Maya Lindqvist'); await t.locator('input[type=checkbox]').check();
  await t.locator('button', { hasText: 'Sign the agreement' }).click();
  await t.waitForSelector('text=Thank you', { timeout: 15000 });
  // display reads are cached for a short while: look again until the new invitation shows
  for (let i = 0; i < 8; i++) { await p.goto(url + '?step=3', { waitUntil: 'networkidle' }); if (await p.locator('a', { hasText: 'Open the thread in Teacher Outreach' }).count()) break; await p.waitForTimeout(10000); }
  const thread = await p.locator('a', { hasText: 'Open the thread in Teacher Outreach' }).getAttribute('href');
  ok(/view=invitations/.test(thread), 'Step 3 links to the teacher’s thread', thread);
  await p.goto(BASE + thread, { waitUntil: 'networkidle' });
  const rail = (await p.locator('.ib-rail').innerText()).replace(/\s+/g, ' ');
  ok(/Onboarding/.test(rail) && /Say yes and sign the agreement\s*Done/.test(rail) && /Readings for students/.test(rail), 'the thread lists the onboarding steps, the agreement done', rail);
  ok(await p.locator('.ib-rail a', { hasText: 'Set up in Program Design' }).count() === 1, 'and links back to Program Design');
  ok(await p.locator('.ib-planned .ib-pl').count() === 4 && /Planned · not sending yet/.test(await p.locator('.ib-planned').innerText()), 'four planned reminders show in the thread');
  const tag = (await p.locator('.ib-list li[aria-current] .ib-step').allInnerTexts()).join('|');
  ok(/^Step \d of 8$/.test(tag), 'the conversation list tags the teacher with their step of 8', tag);
  await p.screenshot({ path: __dirname + '/out/pd/hub-ours.png', fullPage: true });
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
