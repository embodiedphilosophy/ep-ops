// The bank feed (lib/ops/bankfeed.js, /api/ops/bank, Business › Finance › Bank feed), on the Plaid mock and the mock sheets:
// before a bank is connected the panel offers Connect Relay; connecting (the step after Plaid's own window, which can't load
// here) keeps the login sealed and syncs once: cash (both checking accounts added up) goes to Config with the time; money out
// becomes Expenses rows (Month and P&L line left to the sheet's formulas), filed like the same payee before (Google →
// Software, PayPal → Meta ads), a move between the two accounts as a transfer, an unknown payee as Other Expense "to check";
// nothing before the last imported row, pending, money in, or a row already there; the panel lists the accounts and the row
// to check, and filing it writes the category; a second sync adds nothing; Ichha can't see it; the hourly job needs its key;
// Disconnect; no secret or access key in the page or the log; phone width. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', MOCK = 'http://localhost:4555', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const logText = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
const ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
(async () => {
  await fetch(`${MOCK}/__tabs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabs: {
    Expenses: [['Expenses — money out of the business'], ['One row per payment…'], ['Date', 'Month', 'Payee', 'Category', 'Program', 'Amount', 'P&L line', 'Account', 'Notes', 'Bank reference'],
      ['2026-09-01', '2026-09', 'Google', 'Software & Subscriptions', 'General / Overhead', 274.37, 'Operating', 'Relay 2718 (card 9029)', '', 'Corporate Card - 9029'],
      ['2026-09-02', '2026-09', 'Paypal', 'Meta ads (paid from bank)', 'General / Overhead', 559.13, 'Excluded', 'Relay 2718', 'Meta ads billed through PayPal', 'Corporate Card - 6783'],
      ['2026-09-30', '2026-09', 'Google', 'Software & Subscriptions', 'General / Overhead', 12, 'Operating', 'Relay 2718', '', ''],
      [ago(6), ago(6).slice(0, 7), 'DigitalOcean', 'Software & Subscriptions', 'General / Overhead', 62.6, 'Operating', 'Relay 2718', '', 'imported by hand']],
    Config: [['Config'], [], ['Settings'], ['Monthly revenue goal ($)', '$50,000'], ['ROAS target (x)', '1.5x'], ['Revenue-after-ads goal ($)', '$1,000,000'], ['Relay cash balance ($)', '$8,136'], ['Cash balance as of', '2026-09-30'], ['Ad spend ceiling (% of revenue)', '20%']],
  } }) });
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    const api = (body, method = 'POST') => p.evaluate(async ([bd, m]) => { const r = await fetch('/api/ops/bank', m === 'GET' ? {} : { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) }); return { status: r.status, ...(await r.json()) }; }, [body, method]);
    await p.goto(U + '/ops/business?view=finance'); const panel = p.locator('section[aria-label="Bank feed"]'); await panel.locator('.fc-sub, .bank-item').first().waitFor({ timeout: 30000 });
    if (name === 'desktop') {
      ck('before connecting, the panel offers Connect Relay', /No bank connected/.test(await panel.innerText()) && await panel.getByRole('button', { name: 'Connect Relay' }).count() === 1);
      const link = await api({ action: 'link' });
      ck('Connect asks Plaid for a sign-in window', link.status === 200 && link.linkToken === 'link-sandbox-mock');
      const c = await api({ action: 'connect', publicToken: 'public-sandbox-mock', institution: 'Relay' });
      ck('connecting syncs once: eight payments added', c.status === 200 && /8 payments added/.test(c.message || ''), JSON.stringify(c));
      const log = logText(), app = JSON.stringify((await (await fetch(`${MOCK}/v4/spreadsheets/x/values/${encodeURIComponent("'Expenses'!A1:J40")}`, { headers: { Authorization: 'Bearer x' } })).json()).values.slice(7));
      ck('…Google filed as Software, PayPal as Meta ads, Acme to check, the move as a transfer', /"Google","Software & Subscriptions"/.test(app) && /"PayPal","Meta ads \(paid from bank\)"/.test(app) && /"Acme Printing","Other Expense".*check the category/.test(app) && /"Transfer between accounts"/.test(app), app.slice(0, 400));
      ck('…Month and P&L line left to the sheet (null)', /\["\d{4}-\d\d-\d\d",null,"Google"/.test(app) && /,null,"Relay 2718"/.test(app));
      ck('…nothing old, pending, money in, or already there', !/Pending Thing|Stripe|274\.37|62\.6/.test(app));
      ck('cash (both accounts) and the time go to Config', /'Config'!B7.*16345\.67|16345\.67/.test(log) && /\d{4}-\d\d-\d\d \d{1,2}:\d\d (AM|PM) ET/.test(log), log.split('\n').filter(l => /Config/.test(l)).slice(-3).join(' | ').slice(0, 300));
      ck('no secret or access key in the log', !/access-sandbox-mock|mock-plaid-secret/.test(log.split('\n').filter(l => !/^PLAID/.test(l)).join('\n')));
      await p.reload(); await panel.locator('.bank-item').waitFor({ timeout: 30000 });
    } else { await panel.locator('.bank-item').waitFor({ timeout: 30000 }); }
    const txt = await panel.innerText();
    ck(`${name}: the panel lists Relay's accounts and balances`, /Relay/.test(txt) && /EP Operating ··2718/.test(txt) && /\$12,345\.67/.test(txt) && /\$4,000\.00/.test(txt), txt.slice(0, 300));
    ck(`${name}: …and no access key`, !/access-sandbox-mock/.test(await p.content()));
    if (name === 'desktop') {
      ck('To check is one line per payee: 5 payments from 3 payees', /5 payments from 3 payees/.test(txt) && await panel.locator('.bank-check li').count() === 3, txt.slice(-500));
      ck('…Audible’s three payments are one line, with their total', /Audible · 3 payments, \$33\.50/.test(txt));
      ck('…Vercel comes with Software already suggested', await panel.getByRole('combobox', { name: 'Category for Vercel' }).inputValue() === 'Software & Subscriptions');
      await panel.getByRole('combobox', { name: /Category for Acme Printing/ }).selectOption('Fulfillment & Shipping');
      await p.waitForFunction(() => /2 payees/.test(document.querySelector('section[aria-label="Bank feed"]').innerText), null, { timeout: 20000 });
      await panel.getByRole('button', { name: 'File them all as suggested' }).click();
      await p.waitForFunction(() => !/To check/.test(document.querySelector('section[aria-label="Bank feed"]').innerText), null, { timeout: 20000 });
      const after = JSON.stringify((await (await fetch(`${MOCK}/v4/spreadsheets/x/values/${encodeURIComponent("'Expenses'!A1:J40")}`, { headers: { Authorization: 'Bearer x' } })).json()).values);
      ck('filing one payee writes its category and clears it from the list', /"Acme Printing","Fulfillment & Shipping"[^\]]*"From the bank feed"/.test(after), after.slice(-600));
      ck('“File them all as suggested” files the rest (Vercel as Software, Audible as Other Expense)', /"Vercel","Software & Subscriptions"[^\]]*"From the bank feed"/.test(after) && (after.match(/"Audible","Other Expense"[^\]]*"From the bank feed"/g) || []).length === 3 && !/check the category/.test(after));
      await panel.getByRole('button', { name: 'Sync now' }).click();
      await p.waitForFunction(() => /No new payments/.test(document.querySelector('section[aria-label="Bank feed"]').innerText), null, { timeout: 30000 });
      ck('a second sync adds nothing new', true);
      const ic = await b.newContext(); await ic.addCookies([{ name: 'ep_ops', value: as('ichha@example.com'), url: U }]); const ip = await ic.newPage(); await ip.goto(U + '/ops/today');
      const icr = await ip.evaluate(async () => (await fetch('/api/ops/bank')).status); await ic.close();
      ck('Ichha can’t see the bank feed', icr === 403);
      ck('the hourly job needs its key', (await fetch(`${U}/api/ops/bank-sync`)).status === 401);
    }
    ck(`${name}: no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    if (name === 'phone') {
      await panel.getByRole('button', { name: 'Disconnect' }).click();
      await p.waitForFunction(() => /No bank connected/.test(document.querySelector('section[aria-label="Bank feed"]').innerText), null, { timeout: 20000 });
      ck('Disconnect removes the connection (and tells Plaid)', /PLAID \/item\/remove/.test(logText()));
    }
    ck(`${name}: no page errors`, !errs.length, errs.join(' | '));
    await ctx.close();
  }
  await fetch(`${MOCK}/__tabs?reset=1`);
  await b.close(); process.exit(bad ? 1 : 0);
})();
