// The Scaffolding editor when Google is busy (17 Dec 2026): the preview's own read can be refused (429). The editor must say
// so in words with Try again, never show the raw error where the email goes, and Try again must draw the preview.
// Also: opening an issue reads the Master Schedule from the cached copy (no fresh read for display). Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const list = await (await ctx.request.get(U + '/api/ops/email/newsletter')).json();
  const it = (list.issues || []).find(i => i.state !== 'Sent') || (list.issues || [])[0];
  ck('there is an issue to open', !!it, JSON.stringify(list).slice(0, 200));
  // Google busy: the preview read fails once
  let refused = 0;
  await p.route(/\/api\/ops\/email\/newsletter\?date=.*preview=1/, async r => {
    if (refused++ === 0) return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Google is busy for a moment (too many reads this minute). Try again in a minute.' }) });
    return r.continue();
  });
  await p.goto(`${U}/ops/scaffolding?date=${it.send_date}`);
  const msg = p.getByText('Google is busy for a moment');
  await msg.waitFor({ timeout: 20000 }).catch(() => {});
  ck('busy: says so in words', await msg.count() === 1);
  const frameText = await p.frameLocator('aside.em-pre iframe').locator('body').innerText().catch(() => '');
  ck('busy: no raw error in the email’s place', !/"error"/.test(frameText), frameText.slice(0, 120));
  await p.getByRole('button', { name: 'Try again' }).click();
  await p.waitForFunction(() => { const f = document.querySelector('aside.em-pre iframe'); return f && f.srcdoc && f.srcdoc.length > 400; }, null, { timeout: 30000 }).catch(() => {});
  ck('Try again draws the preview', (await p.locator('aside.em-pre iframe').getAttribute('srcdoc') || '').length > 400);
  ck('the message goes away', await msg.count() === 0);
  // The API itself
  const r = await ctx.request.get(`${U}/api/ops/email/newsletter?date=${it.send_date}&preview=1`);
  ck('preview answers with the email', r.ok() && (await r.text()).length > 400, String(r.status()));
  const one = await ctx.request.get(`${U}/api/ops/email/newsletter?date=${it.send_date}`);
  ck('the issue opens', one.ok(), String(one.status()));
  ck('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
