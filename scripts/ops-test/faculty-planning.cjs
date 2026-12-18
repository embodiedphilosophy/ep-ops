// Teachers › Faculty planning (Dec 2026): load The Attention Project 2027, the overview first, an invitation that must be made personal
// before it goes, the teacher's reply page (a topic and every date they could teach), placing them (their Ops invitation for that date),
// a core teacher's away Mondays and the rota, the guest-Monday fallback, Today's card, and phone width.
// Needs the 2027 sessions in the mock: MOCK_PLAN_2027=1 bash scripts/ops-test/run.sh. Writes go to the mock (out/mock.log); nothing is
// emailed for real: "Send from …'s Gmail" goes to the mock Gmail and the test address (section 8). The rest uses "I sent it myself".
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', PLAN = `${BASE}/ops/teachers?view=planning`;
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const call = (p, body) => p.evaluate(async b => { const r = await fetch('/api/ops/planning', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; }, body);
const log = () => fs.readFileSync(__dirname + '/out/mock.log', 'utf8');
const overflow = p => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage();
  p.on('dialog', d => d.accept());
  p.on('pageerror', e => { console.log('PAGE ERROR', e.message); process.exitCode = 1; });

  // 1. No plan yet: one button loads it
  await p.goto(PLAN, { waitUntil: 'networkidle' });
  ok(/Load this plan/.test(await p.locator('main.ops').innerText()), 'empty state offers to load the plan');
  ok(/← Inbox/.test(await p.locator('.ops-back').innerText().catch(() => '')) && await p.locator('nav[aria-label="teachers views"]').count() === 0, 'Faculty planning opens under Teachers › Inbox (no tab row, a link back)');
  await p.locator('button', { hasText: 'Load this plan' }).click();
  await p.waitForSelector('.fp-overview', { timeout: 20000 });
  const top = await p.locator('main.ops').innerText();
  { const ib = await ctx.newPage(); await ib.goto(BASE + '/ops/teachers?view=invitations', { waitUntil: 'networkidle' });
    ok((await ib.locator('section.ib-fill a.ib-fill-plan[href*="view=planning"]').count()) === 1, 'the Inbox links to the plan from its Sessions to fill card'); await ib.close(); }
  const lo = top.toLowerCase(); ok(lo.includes('start here') && lo.indexOf('start here') < lo.indexOf('this week'), 'the overview comes first, then this week');
  ok((await p.locator('.fp-table tbody tr').count()) === 12, 'twelve 2027 lectures on the board');
  ok(/No one has offered this date yet/.test(top) && !/Placed\s*\n\s*[A-Z][a-z]+ [A-Z]/.test(top.split('Lectures:')[1] || ''), 'no lecture looks decided in advance');
  ok((await call(p, { action: 'seed' })).status === 400, 'loading twice is refused');

  // 2. People: a returning lecturer with a draft ready
  await p.goto(`${PLAN}&tab=people&show=ready`, { waitUntil: 'networkidle' });
  const href = await p.locator('section[aria-label="Lecture"] .fp-rows a').first().getAttribute('href');
  const id = new URL(BASE + href).searchParams.get('person');
  ok(!!id, `a lecturer to invite (${id})`);
  ok((await call(p, { action: 'person', id, changes: { email: 'teacher.one@example.com' } })).ok, 'email added');
  await p.goto(`${BASE}${href}`, { waitUntil: 'networkidle' });
  ok((await p.locator('.fp-mine.todo').count()) === 1, 'the drafted opening is shaded as "personalise this"');
  await p.locator('button', { hasText: 'I sent it myself' }).click();
  ok(/Change the shaded opening/.test(await p.locator('.fp-compose .fp-msg').innerText().catch(() => '')), 'pressing a button while the opening is Ops’s word for word says why');
  ok(!/Invited/.test(await p.locator('.fp-detail .fp-person-head').first().innerText()), '…and nothing is marked as sent');
  const rest = await p.locator('textarea[aria-label="The rest of the email"]').inputValue();
  const link = (rest.match(/https?:\/\/\S+\/offer\/\S+/) || [])[0];
  ok(/\$200/.test(rest) && /90 minutes/.test(rest) && !!link, 'the full email: fee, 90 minutes, and their reply link');
  ok(!/Jan(uary)? 12[^]*?is yours|we’ve pencilled/i.test(rest), 'the email offers no date as decided');
  const refused = await call(p, { action: 'send', id, subject: 's', greeting: 'Dear T,', opening: (await p.locator('.fp-mine textarea').inputValue()), rest, manual: true });
  ok(refused.status === 400 && /your own/.test(refused.error), 'the server refuses an unedited opening too');
  await p.fill('.fp-mine textarea', 'Your talk on attention at the retreat last spring has stayed with me all year.');
  await p.locator('button', { hasText: 'I sent it myself' }).click();
  await p.waitForSelector('text=marked as sent by hand', { timeout: 15000 });
  await p.goto(`${BASE}${href}`, { waitUntil: 'networkidle' });
  ok(/Invited, nudge/.test(await p.locator('.fp-detail').innerText()), 'marked as invited, with its nudge date');

  // 3. The teacher's reply page (signed link, no sign-in): a theme and two dates
  const tctx = await b.newContext({ viewport: { width: 390, height: 844 } }), t = await tctx.newPage();
  const local = link.replace(/^https?:\/\/[^/]+/, BASE);
  await t.goto(local, { waitUntil: 'networkidle' });
  ok((await t.locator('.of-date').count()) === 12 && (await t.locator('.of-date.keen').count()) === 3, 'reply page: all 12 dates, January–March shaded');
  ok(!(await overflow(t)), 'reply page fits a phone');
  await t.locator('.of-opt input[type=radio]').first().check();
  const theme = (await t.locator('.of-opt span').first().innerText()).split('\n')[0];
  await t.locator('.of-date', { hasText: 'Jan 12' }).locator('input').check();
  await t.locator('.of-date', { hasText: 'Mar 2' }).locator('input').check();
  await t.fill('#of-note', 'Either works; January is better.');
  await t.locator('button', { hasText: 'Send my choices' }).click();
  await t.waitForSelector('text=We have your answer');
  ok(true, `reply sent (${theme}, Jan 12 and Mar 2)`);

  // 4. The board shows the offer; place them on January
  await p.goto(`${PLAN}&tab=lectures`, { waitUntil: 'networkidle' });
  const jan = p.locator('.fp-table tbody tr').first();
  ok(new RegExp(theme.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(await jan.innerText()) && /also offered/.test(await jan.innerText()), 'January shows their offer, topic and other date');
  await jan.locator('button', { hasText: /^Place / }).click();
  await p.waitForFunction(() => /Take off/.test(document.querySelector('.fp-table tbody tr')?.innerText || ''), null, { timeout: 20000 });
  const L = log();
  ok(/Faculty Invitations/.test(L), 'placing made their Ops invitation (Faculty Invitations)');
  ok(/Public Title/.test(L), 'the lecture took their topic as its title');
  const mar = p.locator('.fp-table tbody tr').nth(2);
  ok(/placed on/.test(await mar.innerText()) && (await mar.locator('button', { hasText: /^Place / }).count()) === 0, 'March notes they’re placed elsewhere');

  // 5. Meditation Mondays: a core teacher's away dates → the rota
  await p.goto(`${PLAN}&tab=people`, { waitUntil: 'networkidle' });
  const core = await p.locator('section[aria-label="Meditation Mondays, core"] .fp-rows a').first().getAttribute('href');
  const cid = new URL(BASE + core).searchParams.get('person');
  await call(p, { action: 'person', id: cid, changes: { email: 'core.one@example.com', opening: '' } });
  await call(p, { action: 'status', ids: [cid], status: 'ready' });
  await p.goto(`${BASE}${core}`, { waitUntil: 'networkidle' });
  const crest = await p.locator('textarea[aria-label="The rest of the email"]').inputValue();
  ok(/\$50/.test(crest) && /30 minutes/.test(crest), 'core email: $50 and 30 minutes');
  const clink = (crest.match(/https?:\/\/\S+\/offer\/\S+/) || [])[0].replace(/^https?:\/\/[^/]+/, BASE);
  ok((await call(p, { action: 'send', id: cid, subject: 'Meditation Mondays', greeting: 'Dear C,', opening: 'Thank you for this year.', rest: crest, manual: true })).ok, 'core invitation marked sent');
  await t.goto(clink, { waitUntil: 'networkidle' });
  const mondays = await t.locator('.of-date').allInnerTexts();
  ok(mondays.length > 0 && !mondays.some(d => /Jan 25|Feb 22|Mar 22/.test(d)), `core page lists Jan–Mar Mondays without the fourth Mondays (${mondays.length})`);
  await t.locator('.of-date', { hasText: 'Jan 4' }).locator('input').check();
  await t.locator('button', { hasText: 'Send my choices' }).click();
  await t.waitForSelector('text=We have your answer');
  await p.goto(`${PLAN}&tab=meditation`, { waitUntil: 'networkidle' });
  const rota = await p.locator('section[aria-label="Core rota"]').innerText();
  ok(/Away/.test(rota) && /Approve the rota/.test(rota), 'the rota shows their away Monday and can be approved');
  const guests = await p.locator('section[aria-label="Guest Mondays"]').innerText();
  ok(/Move the sit to another Monday/.test(guests) && (await p.locator('section[aria-label="Guest Mondays"] button', { hasText: 'Give to a core teacher' }).count()) > 0, 'an un-offered fourth Monday can move or go to a core teacher');

  // 6. Today: this week's steps
  await p.goto(`${BASE}/ops`, { waitUntil: 'networkidle' });
  ok((await p.locator('#faculty-planning').count()) === 1, 'Today shows the Faculty planning card');

  // 7. Phone width, every tab
  const phone = await b.newContext({ viewport: { width: 390, height: 844 } });
  await phone.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const q = await phone.newPage();
  for (const tab of ['lectures', 'meditation', 'people']) {
    await q.goto(`${PLAN}&tab=${tab}`, { waitUntil: 'networkidle' });
    ok(!(await overflow(q)), `phone width: ${tab} fits`);
    await q.screenshot({ path: `${__dirname}/out/fp-${tab}-phone.png`, fullPage: true });
    await p.goto(`${PLAN}&tab=${tab}`, { waitUntil: 'networkidle' });
    await p.screenshot({ path: `${__dirname}/out/fp-${tab}.png`, fullPage: true });
  }
  ok(!/sent to the test address|GMAIL SEND/.test(log()), 'nothing was emailed');

  // 8. Send as: a Group 2 lecturer defaults to Floss; switch to Jacob, the sign-off follows, and it goes through Gmail (the mock) as Jacob
  await p.goto(`${PLAN}&tab=people&show=all`, { waitUntil: 'networkidle' });
  const g2 = p.locator('section[aria-label="Lecture"] .fp-rows a', { hasText: 'Group 2' }).first();
  const h2 = await g2.getAttribute('href'), id2 = new URL(BASE + h2).searchParams.get('person');
  await p.goto(`${BASE}${h2}`, { waitUntil: 'networkidle' });
  await p.locator('.fp-compose button', { hasText: /^Send from/ }).click();
  ok(/email address/.test(await p.locator('.fp-compose .fp-msg').innerText().catch(() => '')), 'no email yet: pressing Send says to add it');
  ok((await call(p, { action: 'person', id: id2, changes: { email: 'teacher.two@example.com' } })).ok, 'email added');
  await p.goto(`${BASE}${h2}`, { waitUntil: 'networkidle' });
  const sel = p.locator('.fp-compose select');
  ok(/^floss@/.test(await sel.inputValue()), 'Group 2 defaults to Floss');
  ok(/\nFloss Harry\n/.test(await p.locator('textarea[aria-label="The rest of the email"]').inputValue()), '…and is signed by Floss');
  await sel.selectOption({ index: 0 });
  ok(/\nJacob Kyle\n/.test(await p.locator('textarea[aria-label="The rest of the email"]').inputValue()), 'switching to Jacob changes the sign-off');
  await p.fill('.fp-mine textarea', 'Your book has been on my desk all autumn.');
  await p.locator('.fp-compose button', { hasText: 'Send from Jacob' }).click();
  await p.waitForSelector('text=sent to the test address, from jacob@', { timeout: 15000 });
  const sent = await (await fetch('http://localhost:4555/gmail/__log')).json();
  ok(sent.sent.some(m => /jacob@embodiedphilosophy\.com/.test(m.from || '')), 'it went out through Gmail as Jacob');
  await p.goto(`${BASE}${h2}`, { waitUntil: 'networkidle' });
  ok(/From Jacob Kyle/.test(await p.locator('.fp-compose').innerText().catch(() => '')) || /sent from jacob@/.test(await p.locator('.fp-detail').innerText()), 'the record says it went from Jacob');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
