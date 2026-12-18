// Sessions to fill as a pop-up over the Teacher Outreach inbox (Dec 18 2026), in the browser, desktop and phone: it opens from the inbox's
// quiet link, the program toggle keeps it open on one program, Write to someone opens the composer over the inbox with that program, and
// closing the composer comes back to Sessions to fill on the same program; closing that leaves the inbox. Nothing is sent: it only opens and closes pop-ups (mock, after run.sh).
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const O = __dirname + '/out';
const C = fs.readFileSync(O + '/cookie.txt', 'utf8').trim();
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
async function run(width) {
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 1000 } }); await c.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/ops/teachers', { waitUntil: 'networkidle' });
  await p.locator('section.ib-fill a:has-text("Open sessions to fill")').click(); await p.waitForURL(/gaps=1/); await p.waitForTimeout(800);
  t(`${width}: Sessions to fill opens as a pop-up over the inbox`, await p.locator('dialog.ib-pop.wide[open] h2:has-text("Sessions to fill")').count() === 1 && await p.locator('.ib-grid').count() === 1);
  t(`${width}: no count cards, one list by date`, await p.locator('.gp .sf-tile').count() === 0 && await p.locator('.gp .gp-day').count() > 0);
  const order = await p.locator('.gp .gp-day').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
  const allProgs = new Set(await p.locator('.gp .gp-prog').allInnerTexts());
  t(`${width}: the list mixes programs, day by day`, allProgs.size > 1 && order.length === new Set(order).size, `${allProgs.size} programs over ${order.length} days`);
  await p.screenshot({ path: `${O}/gaps-popup-${width}-all.png` });
  const chips = await p.locator('.gp .gp-bar select option').allInnerTexts();
  await p.locator('.gp .gp-bar select').selectOption({ index: 1 }); await p.waitForURL(/gp=/); await p.waitForTimeout(800);
  const cards = [...new Set(await p.locator('.gp .gp-prog').allInnerTexts())];
  t(`${width}: the program toggle shows one program, still in the pop-up`, await p.locator('dialog.ib-pop.wide[open]').count() === 1 && cards.length <= 1 && (!cards.length || cards[0] === chips[1]), `${chips[1]} → ${cards.join(',')}`);
  await p.screenshot({ path: `${O}/gaps-popup-${width}.png` });
  const w = p.locator('.gp a:has-text("Write to someone"), .gp a:has-text("Invite formally")').first();
  if (await w.count()) {
    await w.click(); await p.waitForURL(/from=gaps/); await p.waitForTimeout(1000);
    t(`${width}: Write to someone opens the composer over the inbox`, await p.locator('dialog.ib-pop[open]:not(.wide)').count() === 1 && await p.locator('.ib-pop h2:has-text("Write to a teacher")').count() === 1 && await p.locator('.ib-grid').count() === 1);
    // A session of a program (Dec 18 2026): the composer opens on that one session, and can switch to the whole program
    t(`${width}: the composer is about that one session`, /event:/.test(p.url()) || /for=event/.test(decodeURIComponent(p.url())), p.url());
    if (await p.locator('#iv-part').count()) {
      const one = await p.locator('#iv-part').inputValue(), opts = await p.locator('#iv-part option').allInnerTexts();
      t(`${width}: Which session: the whole program, then each session`, /^event:/.test(one) && /^The whole program · \d+ sessions$/.test(opts[0]) && opts.length > 2, opts.slice(0, 3).join(' | '));
      const subj = await p.locator('#iv-subject').inputValue();
      await p.locator('#iv-part').selectOption({ index: 0 }); await p.waitForTimeout(200);
      t(`${width}: choosing the whole program changes the letter`, /^series:/.test(await p.locator('#iv-part').inputValue()) && (await p.locator('#iv-subject').inputValue()) !== subj);
    }
    await p.screenshot({ path: `${O}/gaps-popup-${width}-write.png` });
    await p.locator('dialog.ib-pop[open] button.close').click(); await p.waitForURL(/gaps=1/); await p.waitForTimeout(800);
    t(`${width}: closing the composer comes back to Sessions to fill on the same program`, await p.locator('dialog.ib-pop.wide[open]').count() === 1 && await p.locator('.gp .gp-bar select').inputValue() === chips[1]);
  } else t(`${width}: a program with an open session to write about`, false);
  await p.locator('dialog.ib-pop.wide[open] button.close').click(); await p.waitForTimeout(800);
  t(`${width}: closing it leaves the inbox`, !/gaps=1/.test(p.url()) && await p.locator('dialog.ib-pop[open]').count() === 0);
  // Write to a teacher about one session of a program with several (Dec 18 2026): the program, then Which session
  await p.goto('http://localhost:3100/ops/teachers?view=invitations&new=1', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  const progs = await p.locator('#iv-off option').evaluateAll(o => o.map(x => [x.value, x.textContent]));
  const multi = progs.find(o => /^series:/.test(o[0]) && +((o[1].match(/\((\d+) sessions\)/) || [])[1] || 0) > 1);
  t(`${width}: a program with several sessions to test with`, !!multi);
  if (multi) {
    await p.locator('#iv-off').selectOption(multi[0]); await p.waitForTimeout(300);
    const parts = await p.locator('#iv-part option').allInnerTexts();
    t(`${width}: Which session offers the whole program, then each session`, /^The whole program · \d+ sessions$/.test(parts[0]) && parts.length > 2, parts.join(' | '));
    await p.locator('#iv-part').selectOption({ index: 2 }); await p.waitForTimeout(300);
    const subj = await p.locator('#iv-subject').inputValue(), title = parts[2].split(' · ').pop();
    t(`${width}: one session chosen: the letter is about that session, its name said once`, /^event:/.test(await p.locator('#iv-part').inputValue()) && await p.locator('#iv-off').inputValue() === multi[0] && subj.includes(title) && subj.split(title.split(' ')[0]).length === 2, subj);
  }
  await p.goto('http://localhost:3100/ops/teachers', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  // The inbox's own dropdowns: the folder (with counts) and the program
  await p.locator('.ib-list h2 select').selectOption('confirmed'); await p.waitForURL(/folder=confirmed/); await p.waitForTimeout(600);
  t(`${width}: the folder dropdown moves to that folder`, await p.locator('.ib-list h2 select').inputValue() === 'confirmed');
  // The address book opens over the inbox, and a person's record stays inside it
  await p.locator('.ib-more a:has-text("Address book")').click(); await p.waitForURL(/ab=1/); await p.waitForTimeout(800);
  t(`${width}: the address book opens as a pop-up over the inbox`, await p.locator('dialog.ib-pop.wide[open] h2:has-text("Address book")').count() === 1 && await p.locator('.ib-grid').count() === 1);
  if (await p.locator('.ib-pop .td-list li').count() > 1) {
    const name = (await p.locator('.ib-pop .td-list li').nth(1).locator('b').innerText()).trim();
    await p.locator('.ib-pop .td-list li').nth(1).locator('a').click(); await p.waitForURL(/at=/); await p.waitForTimeout(800);
    t(`${width}: choosing a person shows their record, still in the pop-up`, await p.locator('dialog.ib-pop.wide[open] .td-rec h2').innerText() === name);
  }
  await p.screenshot({ path: `${O}/address-book-${width}.png` });
  await p.locator('dialog.ib-pop.wide[open] button.close').click(); await p.waitForTimeout(800);
  t(`${width}: closing the address book leaves the inbox`, !/ab=1/.test(p.url()) && await p.locator('dialog.ib-pop[open]').count() === 0);
  t(`${width}: no page errors`, errs.length === 0, errs.join(' | '));
  await b.close();
}
(async () => { await run(1440); await run(390); console.log(fails ? `${fails} failed` : 'all ok'); process.exit(fails ? 1 : 0); })();
