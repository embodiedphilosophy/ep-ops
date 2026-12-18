// Program Design › Teachers → Teacher Outreach (Jacob, 17 Dec 2026): saving the choices makes the drafts (first ready, the rest held back), they
// are edited and sent from the inbox with a sender and a reply-by date, the email carries Yes and Not this time, a no makes the next choice's
// draft ready, and nothing is sent by itself. Someone new (Dec 18 2026) gets the informal first email instead, and goes into the address book. Fresh mock: bash scripts/ops-test/run.sh, then node scripts/ops-test/invite-drafts.cjs. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
const until = async (p, url, test, tries = 8) => { for (let i = 0; i < tries; i++) { await p.goto(url, { waitUntil: 'networkidle' }); if (await test()) return true; await p.waitForTimeout(8000); } return false; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  const mk = await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School: The Attention Project' });
  const slug = mk.j.series;
  await post(p, '/api/ops/program', { action: 'foundation', series: slug, changes: { curriculum: [{ id: 'l1', type: 'lecture', title: 'The Scattered Mind', description: '', modules: [] }] } });
  // Save the choices (Ana and Ben as teachers already known, so their drafts are the formal invitation; someone new is the last section)
  const first = await post(p, '/api/ops/program', { action: 'picks', series: slug, picks: { l1: [{ name: 'Ana Ruiz', email: 'ana@example.org' }, { name: 'Ben Ode', email: 'ben@example.org' }] } });
  const saved = first.j.message || '';
  ok(/1 draft ready to send and 1 held back/.test(saved), 'saving says what was made in Teacher Outreach', saved);
  // Teacher Outreach: the draft and the held one
  const drafts = `${BASE}/ops/teachers?view=invitations&folder=drafts`;
  ok(await until(p, drafts, async () => (await p.locator('.ib-list li', { hasText: 'Ana Ruiz' }).count()) === 1), 'Ana’s draft is in Drafts');
  await p.locator('.ib-list li', { hasText: 'Ana Ruiz' }).locator('a').click(); await p.waitForLoadState('networkidle');
  ok(await p.locator('.idr').count() === 1 && await p.locator('.ib-thread textarea').first().inputValue().then(v => /The Scattered Mind/.test(v)), 'the draft opens with its letter, ready to edit');
  ok(await p.getByRole('button', { name: 'Send the invitation' }).count() === 1, 'and a Send button');
  const replyBy = await p.locator('.idr input[type=date]').inputValue();
  ok(/^\d{4}-\d\d-\d\d$/.test(replyBy), `a reply-by date is filled in (${replyBy})`);
  await p.goto(`${BASE}/ops/teachers?view=invitations&folder=held`, { waitUntil: 'networkidle' });
  await p.locator('.ib-list li', { hasText: 'Ben Ode' }).locator('a').click(); await p.waitForLoadState('networkidle');
  ok(/Held back · choice 2/.test(await p.locator('.idr-state').innerText()) && /Ana Ruiz/.test(await p.locator('.idr-state').innerText()), 'Ben is held back behind Ana');
  ok(await p.getByRole('button', { name: 'Send the invitation' }).count() === 0, 'a held one can’t be sent');
  await p.locator('.idr-full input').fill('Teaching The Scattered Mind?'); await p.getByRole('button', { name: 'Save the draft' }).click();
  await p.waitForFunction(() => /Saved/.test(document.querySelector('.idr .pf-saved')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  ok(/Saved/.test(await p.locator('.idr .pf-saved').innerText()), 'a held one can be written ahead and saved');
  // Send Ana's
  await p.goto(drafts, { waitUntil: 'networkidle' });
  await p.locator('.ib-list li', { hasText: 'Ana Ruiz' }).locator('a').click(); await p.waitForLoadState('networkidle');
  const froms = await p.locator('.idr select option').allInnerTexts();
  ok(froms.length >= 1, `who it comes from can be chosen (${froms.join(' / ')})`);
  await p.getByRole('button', { name: 'Send the invitation' }).click();
  await p.waitForFunction(() => /Sent/.test(document.querySelector('.idr .pf-saved')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  ok(/Sent .*answer by/.test(await p.locator('.idr .pf-saved').innerText()), 'it is sent, with its reply-by date', await p.locator('.idr .pf-saved').innerText());
  // The email on the conversation carries the two links
  let body = '';
  await until(p, `${BASE}/ops/teachers?view=invitations&folder=waiting`, async () => { const li = p.locator('.ib-list li', { hasText: 'Ana Ruiz' }); if (!(await li.count())) return false; await li.locator('a').click(); await p.waitForLoadState('networkidle'); body = await p.locator('.ib-thread').innerText(); return /\/invite\//.test(body); });
  ok(/Yes, I'd love to: http\S+\/invite\/\S+\?a=yes/.test(body) && /Not this time: http\S+\?a=no/.test(body), 'the email has Yes and Not this time');
  ok(/reply by/.test(await p.locator('.ib-with').innerText()), 'the conversation shows the reply-by date');
  // Ana says no: Ben's draft is ready
  const no = body.match(/Not this time: (http\S+\?a=no)/)?.[1] || '';
  const t = await ctx.newPage(); await t.goto(no.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: 'networkidle' });
  await t.getByRole('button', { name: 'Yes, decline' }).click(); await t.waitForTimeout(2500);
  ok(/Thank you for letting us know/.test(await t.locator('body').innerText()), 'Ana declines from the link');
  ok(await until(p, drafts, async () => (await p.locator('.ib-list li', { hasText: 'Ben Ode' }).count()) === 1), 'Ben’s invitation moves to Drafts');
  await p.locator('.ib-list li', { hasText: 'Ben Ode' }).locator('a').click(); await p.waitForLoadState('networkidle');
  ok(/Ana Ruiz said no/.test(await p.locator('.idr-state').innerText()) && await p.locator('.idr-full input').inputValue() === 'Teaching The Scattered Mind?', 'it says why, and keeps what was written ahead');
  ok(await p.getByRole('button', { name: 'Send the invitation' }).count() === 1, 'and can now be sent');
  await p.screenshot({ path: `${OUT}/invite-draft-1440.png`, fullPage: true });
  // Ben is not sent by itself
  await p.goto(`${BASE}/ops/teachers?view=invitations&folder=waiting`, { waitUntil: 'networkidle' });
  ok(await p.locator('.ib-list li', { hasText: 'Ben Ode' }).count() === 0, 'nothing was sent to Ben by itself');
  // Saving the same choices again makes nothing new
  const again = await post(p, '/api/ops/program', { action: 'picks', series: slug, picks: { l1: [{ name: 'Ana Ruiz', email: 'ana@example.org' }, { name: 'Ben Ode', email: 'ben@example.org' }] } });
  ok(again.status === 200 && !/draft/.test(again.j.message), 'saving the same choices again makes nothing new', again.j.message);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(drafts, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  // Someone new, typed into a choice (Dec 18 2026): the draft is the informal first email, nothing to click, and they join the address book
  await post(p, '/api/ops/program', { action: 'foundation', series: slug, changes: { curriculum: [{ id: 'l1', type: 'lecture', title: 'The Scattered Mind', description: '', modules: [] }, { id: 'l2', type: 'lecture', title: 'Attention as Love', description: '', modules: [] }] } });
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.goto(`${BASE}/ops/programs/${slug}?step=3`, { waitUntil: 'networkidle' });
  const r2 = p.locator('.tp-row', { hasText: 'Attention as Love' });
  await r2.locator('.tp-pick').first().locator('label input').fill('Hana Mori'); await p.locator('.tp h2').click();
  ok(/friendly “would you be interested\?” email/.test(await r2.locator('.tp-tag').innerText()), 'a new name says they will first get a friendly email');
  await r2.locator('.tp-pick').first().locator('input[type=email]').fill('hana@example.org'); await p.locator('.tp h2').click();
  await p.getByRole('button', { name: 'Save the choices' }).click();
  await p.waitForFunction(() => /Teacher Outreach/.test(document.querySelector('.tp-save .pf-saved')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  ok(/1 draft ready/.test(await p.locator('.tp-save .pf-saved').innerText()), 'saving makes her draft', await p.locator('.tp-save .pf-saved').innerText());
  ok(await until(p, `${BASE}/ops/programs/${slug}?step=3`, async () => /Hana Mori · hana@example\.org · added .*, not asked yet/.test(await p.locator('.tp-book').textContent()), 4), 'she is now in the address book, not asked yet');
  ok(await until(p, drafts, async () => (await p.locator('.ib-list li', { hasText: 'Hana Mori' }).count()) === 1), 'Hana’s draft is in Drafts');
  await p.locator('.ib-list li', { hasText: 'Hana Mori' }).locator('a').click(); await p.waitForLoadState('networkidle');
  const letter = await p.locator('.ib-thread textarea').first().inputValue();
  ok(/^Dear Hana,/.test(letter) && /would love you to give a talk/.test(letter) && !/link below/.test(letter), 'it is the friendly first letter, not the invitation', letter);
  ok(/new to EP/.test(await p.locator('.idr-note').innerText()) && await p.getByRole('button', { name: 'Send the first email' }).count() === 1, 'it says why, with Send the first email');
  await p.getByRole('button', { name: 'Send the first email' }).click();
  await p.waitForURL(u => !/folder=drafts/.test(String(u)), { timeout: 15000 }).catch(() => {}); await p.waitForLoadState('networkidle');
  const conv = await p.locator('main.ops').innerText();
  ok(/Waiting on Hana/.test(conv) && /First email/.test(conv), 'sent: her conversation opens, waiting on her reply', p.url());
  ok(!/Invitation\s*\n\s*Fri/.test(conv), 'the formal invitation isn’t marked as sent', conv.slice(conv.indexOf('Waiting on Hana'), conv.indexOf('Waiting on Hana') + 200));
  let hb = '';
  await until(p, `${BASE}/ops/teachers?view=invitations`, async () => { const li = p.locator('.ib-list li', { hasText: 'Hana Mori' }); if (!(await li.count())) return false; await li.first().locator('a').click(); await p.waitForLoadState('networkidle'); hb = await p.locator('.ib-thread').innerText(); return /give a talk/.test(hb); });
  ok(/give a talk/.test(hb) && !/\/invite\//.test(hb), 'the email on the conversation has nothing to click');
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
