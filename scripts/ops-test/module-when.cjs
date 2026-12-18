// Program Design › Curriculum: a module's date and time (Dec 18 2026). Change them, save, and the module takes its new place in the list
// (date, then time of day); a bad time and someone else's earlier move are refused; the pure ordering rule; phone width.
// Fresh mock: bash scripts/ops-test/run.sh. Mock only (the writes go to the mock sheet).
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out', PROG = 'P-ws-inner-pilgrimage';
let fails = 0; const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : String(d).slice(0, 400)); if (!c) fails++; };
const post = (p, body) => p.evaluate(async b => { const r = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, body);
const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

(async () => {
  // The rule itself
  const { minutesOf, byWhen, sheetTime, boxTime } = await import('../../lib/ops/when.js');
  ok(minutesOf('9am ET') === 540 && minutesOf('7:30pm ET') === 1170 && minutesOf('12pm ET') === 720 && minutesOf('12am') === 0 && minutesOf('') === 1440, 'times of day read as minutes');
  ok([{ date: '2027-01-02', time: '7pm ET' }, { date: '2027-01-02', time: '9am ET' }, { date: '2027-01-01', time: '' }].sort(byWhen).map(x => x.time).join('|') === '|9am ET|7pm ET', 'date first, then time');
  ok(sheetTime('19:30') === '7:30pm ET' && sheetTime('09:00') === '9am ET' && sheetTime('12:00') === '12pm ET' && boxTime('7:30pm ET') === '19:30', 'the time box and the sheet agree');

  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const order = async () => p.$$eval('.ps-mod', els => els.map(e => ({ id: e.id.replace('mod-', ''), title: e.querySelector('.ps-title')?.value || '', when: e.querySelector('.ps-when b')?.textContent || '' })));
  await p.goto(`${BASE}/ops/programs/${PROG}?step=2`, { waitUntil: 'networkidle' });
  const before = await order();
  ok(before.length >= 3, 'the program has modules', JSON.stringify(before));
  ok(before.every(m => /\d/.test(m.when)), 'each module shows its date (and time when it has one)', JSON.stringify(before));

  // Move the first module after the last: it goes to the bottom
  const firstId = before[0].id;
  await p.locator('.ps-mod').first().locator('.ps-when').click();
  const dateBox = p.locator('.ps-mod').first().locator('input[type=date]');
  // 400 days after the first module is surely after the last
  const cur = await dateBox.inputValue();
  await dateBox.fill(add(cur, 400));
  await p.locator('.ps-mod').first().locator('input[type=time]').fill('19:30');
  await p.locator('.ps-mod').first().getByRole('button', { name: 'Save' }).click();
  await p.waitForFunction(() => /now module \d+ of \d+/.test(document.querySelector('.ps-list .pf-saved')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  const said = await p.locator('.ps-list .pf-saved').innerText();
  ok(new RegExp(`now module ${before.length} of ${before.length}`).test(said), 'the message says where it went', said);
  let after = []; for (let i = 0; i < 20; i++) { await p.waitForTimeout(1500); after = await order(); if (after.at(-1)?.id === firstId) break; }
  ok(after.at(-1)?.id === firstId, 'it moved to the bottom of the list', JSON.stringify(after.map(m => m.id)));
  ok(/7:30pm ET/.test(after.at(-1)?.when || ''), 'with its new time', after.at(-1)?.when);
  ok(await p.locator(`#mod-${firstId}.ps-flash`).count() === 1, 'the moved module is lit');

  // Same day, earlier time: it goes before the other one on that day
  const a = after.at(-1), other = after.at(-2);
  const otherDate = await p.locator(`#mod-${other.id} .ps-when`).click().then(() => p.locator(`#mod-${other.id} input[type=date]`).inputValue());
  await p.locator(`#mod-${other.id}`).getByRole('button', { name: 'Cancel' }).click();
  const r1 = await post(p, { action: 'when', id: other.id, date: otherDate, time: '9pm ET', before: { date: otherDate } });
  const r2 = await post(p, { action: 'when', id: a.id, date: otherDate, time: '8am ET', before: { date: add(cur, 400) } });
  ok(r1.status === 200 && r2.status === 200 && /now module \d+ of/.test(r2.j.message), 'same-day saves', JSON.stringify([r1, r2]));
  await p.reload({ waitUntil: 'networkidle' });
  let o3 = []; for (let i = 0; i < 20; i++) { o3 = await order(); if (o3.findIndex(m => m.id === a.id) < o3.findIndex(m => m.id === other.id)) break; await p.waitForTimeout(1500); await p.reload({ waitUntil: 'networkidle' }); }
  ok(o3.findIndex(m => m.id === a.id) === o3.findIndex(m => m.id === other.id) - 1, 'on one day, the earlier time comes first', JSON.stringify(o3));

  // Refusals
  ok((await post(p, { action: 'when', id: a.id, date: otherDate, time: 'half past nine', before: { date: otherDate } })).status === 400, 'a time that isn’t a time is refused');
  const stale = await post(p, { action: 'when', id: a.id, date: add(otherDate, 1), time: '', before: { date: '2020-01-01' } });
  ok(stale.status === 409 && /Someone moved this/.test(stale.j.error), 'someone else’s earlier move is not overwritten', JSON.stringify(stale));
  ok(/Date/.test(fs.readFileSync(OUT + '/mock.log', 'utf8')), 'the dates were written to the (mock) sheet');
  ok(!errs.length, 'no page errors', errs.join(' | '));

  const m = await b.newContext({ viewport: { width: 390, height: 900 } }); await m.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const q = await m.newPage(); await q.goto(`${BASE}/ops/programs/${PROG}?step=2`, { waitUntil: 'networkidle' });
  await q.locator('.ps-when').first().click();
  ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone: no sideways scroll with the date box open');
  await q.screenshot({ path: OUT + '/module-when-phone.png' }); await p.screenshot({ path: OUT + '/module-when.png' });
  await b.close(); console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
