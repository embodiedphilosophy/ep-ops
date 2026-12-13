// YouTube (Dec 2026): choosing the stretch when approving. A proposal says the full talk's length and that the cut is about 15–20 minutes;
// approving offers "Pick the best 15–20 minutes for me" or "I'll set the in and out"; a chosen stretch shows its length and warns outside
// 10–25 minutes, and the in/out go to the pipeline as strings (mock GitHub logs the dispatch); "pick for me" sends none. Proposals are
// seeded through the pipeline's own endpoint into the dashboard's memory (no database locally). Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100'; let bad = 0; const ck = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } else console.log('ok  ', n); };
const DIRECTOR = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const LOG = path.join(__dirname, 'out/mock.log');
(async () => {
  const seed = await fetch(U + '/api/youtube/proposals', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPS_PIPELINE_SECRET}` },
    body: JSON.stringify({ week_of: '2026-12-14', proposals: [
      { vimeo_id: '111', title: 'Talk One', link: 'https://vimeo.com/111', duration_sec: 4565, plays: 10, teacher: 'Dr. One', reason: 'A reason', angle: 'An angle' },
      { vimeo_id: '222', title: 'Talk Two', link: 'https://vimeo.com/222', duration_sec: 3600, plays: 5, teacher: 'Dr. Two', reason: 'Another', angle: 'Another angle' }] }) });
  ck('proposals seeded through the pipeline endpoint', seed.ok);
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: DIRECTOR, url: U }]); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const dialogs = []; p.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await p.goto(U + '/ops/youtube'); await p.waitForSelector('.ops-yt-card');
  const one = p.locator('.ops-yt-card', { hasText: 'Talk One' });
  ck('a proposal says the full length and that the cut is about 15–20 minutes', /Full talk 1:16:05\. The YouTube cut is one stretch of about 15–20 minutes/.test(await one.innerText()));
  await one.getByRole('button', { name: 'Approve' }).click();
  ck('approving asks which stretch, pick-for-me first', await one.getByLabel('Pick the best 15–20 minutes for me').isChecked());
  await one.getByLabel('I’ll set the in and out').check();
  await one.getByLabel('In', { exact: true }).fill('10:00'); await one.getByLabel('Out', { exact: true }).fill('50:00');
  ck('a 40-minute stretch is flagged as too long', /40:00 long, longer than the 15–20 minutes/.test(await one.locator('.ops-yt-io').innerText()));
  await one.getByLabel('Out', { exact: true }).fill('28:30');
  ck('an 18-minute stretch is fine', /18:30 long$/.test((await one.locator('.ops-yt-io .ops-help.mono').innerText()).trim()));
  fs.writeFileSync(LOG + '.mark', String(fs.statSync(LOG).size));
  await one.getByRole('button', { name: 'Make the cut' }).click(); await p.waitForTimeout(1500);
  const tail = fs.readFileSync(LOG, 'utf8').slice(Number(fs.readFileSync(LOG + '.mark', 'utf8')));
  ck('the chosen in and out go to the pipeline as strings', /"start":"600"/.test(tail) && /"end":"1710"/.test(tail));
  ck('no confirm for a stretch inside 10–25 minutes', dialogs.length === 0);
  ck('the card says which stretch is being cut', /Cutting 10:00–28:30 \(18:30\)/.test(await one.innerText()));
  const two = p.locator('.ops-yt-card', { hasText: 'Talk Two' });
  fs.writeFileSync(LOG + '.mark', String(fs.statSync(LOG).size));
  await two.getByRole('button', { name: 'Approve' }).click(); await two.getByRole('button', { name: 'Make the cut' }).click(); await p.waitForTimeout(1500);
  const tail2 = fs.readFileSync(LOG, 'utf8').slice(Number(fs.readFileSync(LOG + '.mark', 'utf8')));
  ck('"pick for me" sends no in or out', /"start":null/.test(tail2) && /"end":null/.test(tail2));
  const pc = await b.newContext({ viewport: { width: 390, height: 800 } }); await pc.addCookies([{ name: 'ep_ops', value: DIRECTOR, url: U }]); const ph = await pc.newPage();
  await ph.goto(U + '/ops/youtube?tab=skipped'); await ph.goto(U + '/ops/youtube'); await ph.waitForSelector('.ops-yt-card');
  ck('phone: no sideways page scroll', !(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  ck('no page errors', !errs.length);
  await b.close(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
