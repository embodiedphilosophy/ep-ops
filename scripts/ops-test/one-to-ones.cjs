// One-to-ones with more than one mentor (Settings → Sahṛdaya Upāya → One-to-one mentors; lib/mentee/mentors.js, lib/ops/onetoones.js):
// the director sees every mentor's bookings and who mentors when; the guest mentor (the mock's Mary row) signs in, sees only her own booking,
// her open times and a Today panel; Start as host opens Zoom's start link; Cancel needs a line and reaches Calendly (mock log); someone
// who isn't a mentor is sent away and refused by the API; phone width. Fresh run.sh, then:
//   source scripts/ops-test/env.sh && node scripts/ops-test/one-to-ones.cjs
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/lib/node_modules'] }));
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const BASE = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
const cookieFor = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), ...(who ? [who] : [])]).toString();
const GUEST = 'mary' + '@example.com', OTHER = 'floss' + '@example.com';
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };
const log = () => fs.readFileSync(path.join(OUT, 'mock.log'), 'utf8');

(async () => {
  const browser = await chromium.launch();
  const ctx = async (who, vp = { width: 1280, height: 900 }) => { const c = await browser.newContext({ viewport: vp }); await c.addCookies([{ name: 'ep_ops', value: cookieFor(who), url: BASE }]); return c; };

  // Director: everyone's bookings, the rota, the mentor beside each name
  let c = await ctx(''), p = await c.newPage();   // '' → cookie.mjs's default, the director
  await p.goto(`${BASE}/ops/mentorship?view=one-to-ones`);
  let t = await p.textContent('body');
  ok(/One-to-One Mentorship Windows/.test(t), 'director sees the one-to-one mentorship windows');
  ok(/Mary Reilly Nichols/.test(t) && /Jacob Kyle/.test(t), 'both mentors listed');
  ok((await p.locator('.ops-o2o-row').count()) === 4, 'director sees all four bookings');
  ok(/with Mary/.test(t), 'the guest mentor shown beside her booking');
  await Promise.all([p.waitForURL(/[?&]m=/), p.click('a:has-text("1 booked")')]);   // wait for the filtered page before counting
  ok((await p.locator('.ops-o2o-row').count()) === 1, 'filtering to one mentor shows her one booking');
  ok(/Mary Reilly Nichols’s times/.test(await p.textContent('body')) && (await p.locator('.ops-hours').count()) === 1, 'a director can see and set the guest mentor’s times');
  await c.close();

  // The guest mentor: signs in, sees the One-to-ones item, only her booking, open times, Today panel
  c = await ctx(GUEST); p = await c.newPage();
  await p.goto(`${BASE}/ops?skip=1`);   // the mock's teacher hasn't finished onboarding
  t = await p.textContent('body');
  ok(/Your one-to-ones/.test(t), 'guest mentor’s Today shows her one-to-ones');
  ok(await p.locator('a[href="/ops/mentorship"]:has-text("Mentorship")').count() > 0, 'sidebar has One-to-ones for her');
  ok(await p.locator('a[href="/ops/helpdesk"]').count() === 0, 'no Helpdesk for her');
  await p.goto(`${BASE}/ops/mentorship?view=one-to-ones`);
  t = await p.textContent('body');
  ok(/Your one-to-ones/.test(t), 'her page title');
  ok((await p.locator('.ops-o2o-row').count()) === 1, 'she sees only her own booking');
  ok(!/One-to-One Mentorship Windows|Add mentor/.test(t), 'no windows list or Add mentor for her');
  // Her times: a new booking page with no hours, so nothing is open and Circle says times are coming
  ok(/Your times/.test(t) && /“times coming soon”/.test(t), 'no times yet: Circle shows times coming soon');
  const rows = p.locator('.ops-hours-days li');
  ok((await rows.count()) === 3, 'the three window days are listed');
  await rows.first().locator('button:has-text("+ Add hours")').click();
  await rows.first().locator('button:has-text("+ Add hours")').click();   // a second stretch, then a clash
  await rows.first().locator('input[type=time]').nth(2).fill('19:00'); await rows.first().locator('input[type=time]').nth(3).fill('20:00');
  await p.click('button:has-text("Save times")');
  await p.waitForSelector('.ops-hours [role=alert]', { timeout: 8000 }).catch(() => {});
  ok(/overlap/.test(await p.locator('.ops-hours').innerText()) && !/CALENDLY HOURS /.test(log()), 'overlapping hours refused, nothing sent');
  await rows.first().locator('button[aria-label^="Remove"]').nth(1).click();
  await p.click('button:has-text("Save times")');
  await p.waitForSelector('text=Saved. Mentees can book these times now', { timeout: 8000 }).catch(() => {});
  ok(await p.locator('text=Saved. Mentees can book these times now').count() > 0, 'saved, with a plain confirmation');
  ok(/CALENDLY HOURS aa11bb22-guest-1to1 Europe\/London 2026-12-21 18:00-21:00 weekly:0/.test(log()), 'Calendly gets only her day and hours, weekly hours off');
  await p.goto(`${BASE}/ops/mentorship?view=one-to-ones`);
  t = await p.textContent('body');
  ok(/booking shows as open \(1 time free\)/.test(t) && (await p.locator('.ops-o2o-slots li').count()) === 1, 'now open, with the free time listed');
  // The API refuses a past day and a day outside her dates, and someone else's times
  const past = await c.request.post(`${BASE}/api/ops/one-to-ones`, { data: { action: 'hours', timezone: 'Europe/London', days: { '2026-12-01': [{ from: '18:00', to: '19:00' }] } } });
  ok(past.status() === 400 && /already passed/.test((await past.json()).error), 'a past day refused');
  const outside = await c.request.post(`${BASE}/api/ops/one-to-ones`, { data: { action: 'hours', timezone: 'Europe/London', days: { '2027-02-25': [{ from: '18:00', to: '19:00' }] } } });
  ok(outside.status() === 400 && /outside your one-to-one dates/.test((await outside.json()).error), 'a day outside her dates refused');
  const other = await c.request.post(`${BASE}/api/ops/one-to-ones`, { data: { action: 'hours', mentor: 'someone-else' + '@example.com', timezone: 'Europe/London', days: { '2026-12-22': [{ from: '18:00', to: '19:00' }] } } });
  ok((await other.json()).ok && !/CALENDLY HOURS d1488024/.test(log()), 'she can only ever set her own times');
  await p.click('.ops-o2o-row summary');
  const host = await p.getAttribute('a:has-text("Start as host")', 'href');
  ok(!!host, 'Start as host button');
  const r = await c.request.get(BASE + host, { maxRedirects: 0 });
  ok(r.status() >= 300 && r.status() < 400 && /zak=mock/.test(r.headers().location || ''), 'Start as host goes to Zoom’s host start link');
  // Cancel: needs a line, then reaches Calendly
  await p.click('button:has-text("Cancel…")');
  ok(await p.locator('button:has-text("Cancel this one-to-one")').isDisabled(), 'cancel needs a line first');
  await p.fill('.ops-o2o-cancel textarea', 'I’m unwell that evening; please pick another time.');
  await p.click('button:has-text("Cancel this one-to-one")');
  await p.waitForSelector('text=Cancelled. Calendly has emailed', { timeout: 8000 }).catch(() => {});
  ok(await p.locator('text=Cancelled. Calendly has emailed').count() > 0, 'she is told it is cancelled');
  ok(/CALENDLY CANCEL MOCKEV4 I’m unwell/.test(log()), 'the cancellation reached Calendly with her reason');
  await p.waitForTimeout(7000);
  ok((await p.locator('.ops-o2o-row').count()) === 0, 'the list refreshes without it');
  await p.goto(`${BASE}/ops/mentorship?view=one-to-ones`);
  ok((await p.locator('.ops-o2o-row').count()) === 0, 'the booking is gone after cancelling');
  // She can't act on Jacob's bookings
  const nope = await c.request.post(`${BASE}/api/ops/one-to-ones`, { data: { action: 'cancel', uuid: 'MOCKEV1', reason: 'x' } });
  ok(nope.status() === 404 && !/CALENDLY CANCEL MOCKEV1/.test(log()), 'she can’t cancel someone else’s booking');
  // Phone width
  const ph = await ctx(GUEST, { width: 390, height: 844 }), pp = await ph.newPage();
  await pp.goto(`${BASE}/ops/mentorship?view=one-to-ones`);
  const over = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(over <= 1, 'fits a phone (no sideways scroll)');
  await pp.screenshot({ path: path.join(OUT, 'one-to-ones-phone.png'), fullPage: true });
  await p.screenshot({ path: path.join(OUT, 'one-to-ones-guest.png'), fullPage: true });
  await ph.close(); await c.close();

  // Someone who isn't a mentor or a director
  c = await ctx(OTHER); p = await c.newPage();
  await p.goto(`${BASE}/ops/mentorship?view=one-to-ones`);
  ok(!/Your one-to-ones|One-to-One Mentorship Windows/.test(await p.textContent('body')), 'non-mentor staff don’t get the one-to-ones');
  const r2 = await c.request.get(`${BASE}/api/ops/one-to-ones?start=MOCKEV1`, { maxRedirects: 0 });
  ok(!/zoom/.test(r2.headers().location || ''), 'non-mentor gets no Zoom link');
  await c.close();

  await browser.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
