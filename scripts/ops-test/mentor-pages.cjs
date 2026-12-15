// A new mentor's Calendly booking page, made from Settings → Sahṛdaya Upāya → One-to-one mentors (lib/ops/mentorpage.js): adding a row
// with no booking link makes a copy of Jacob's monthly 1:1 (45 min, Zoom, the booking question), switched on, with every hour closed,
// fills in its link and says so; saving again never makes a second page; a row with a link makes nothing; and, against a mock restarted
// with MOCK_CALENDLY_READONLY=1 or MOCK_CALENDLY_NOQUESTIONS=1, the plain notes. Fresh run.sh, `source env.sh`, then:
//   node scripts/ops-test/mentor-pages.cjs            (the main flow)
//   node scripts/ops-test/mentor-pages.cjs readonly   (after MOCK_CALENDLY_READONLY=1 bash scripts/ops-test/run.sh --no-build)
//   node scripts/ops-test/mentor-pages.cjs noquestions (after MOCK_CALENDLY_NOQUESTIONS=1 bash scripts/ops-test/run.sh --no-build)
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/lib/node_modules'] }));
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const BASE = 'http://localhost:3100', OUT = path.join(__dirname, 'out'), MODE = process.argv[2] || 'main';
const log = () => fs.readFileSync(path.join(OUT, 'mock.log'), 'utf8');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };

(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: execFileSync('node', [path.join(__dirname, 'cookie.mjs')]).toString(), url: BASE }]);   // the director
  const save = (changes, row = null, before = {}) => c.request.post(`${BASE}/api/ops/site`, { data: { tab: 'mmentors', row, changes, before } }).then(r => r.json());

  if (MODE === 'readonly') {
    const j = await save({ mentor: 'Guest Two', from: '2027-03-01', to: '2027-03-31', publish: 'TRUE' });
    ok(j.ok && /can’t create event types/.test(j.note || '') && /CALENDLY EVENT TYPE REFUSED/.test(log()), 'a read-only key: the row is still saved, with a plain note');
  } else if (MODE === 'noquestions') {
    const j = await save({ mentor: 'Guest Three', from: '2027-04-01', to: '2027-04-30', publish: 'TRUE' });
    ok(j.ok && /booking_url|added its link/.test(j.note || '') && /didn’t copy the booking question/.test(j.note || ''), 'questions refused: the page is made without them, and the note says to add the question');
    ok(/CALENDLY EVENT TYPE CREATED Sahṛdaya Upāya · 1:1 with Guest Three .*questions:0/.test(log()), 'made the second time without questions');
  } else {
    const p = await c.newPage();
    await p.goto(`${BASE}/ops/settings?view=website&s=mmentors`);
    ok(/leave it empty and Ops makes the mentor’s booking page/.test(await p.textContent('body')), 'the help says an empty link makes the page');
    await p.click('button:has-text("Add a row")');
    await p.fill('#s-mentor', 'Guest Mentor');
    await p.fill('#s-email', 'guest-mentor' + '@example.com');
    await p.fill('#s-from', '2027-02-01'); await p.fill('#s-to', '2027-02-28');
    await p.click('button:has-text("Add")');
    await p.waitForSelector('.ops-site .ops-note[role=status]', { timeout: 15000 }).catch(() => {});
    const note = await p.locator('.ops-site .ops-note[role=status]').innerText().catch(() => '');
    ok(/Made Guest’s booking page in Calendly and added its link/.test(note) && /no open times yet/.test(note), 'a plain note says the page was made and has no open times');
    ok(/CALENDLY EVENT TYPE CREATED Sahṛdaya Upāya · 1:1 with Guest Mentor duration:45 locations:zoom_conference questions:1 active:true/.test(log()), 'a copy of Jacob’s 1:1: 45 minutes, Zoom, the booking question, switched on');
    ok(/CALENDLY HOURS made-1 Europe\/London  weekly:0/.test(log()), 'every hour closed: no weekly hours, no days');
    await p.waitForTimeout(1500);
    ok(/calendly\.com\/embodied-philosophy\/sahrdaya-upaya-1-1-with-guest-mentor/.test(await p.textContent('.ops-site-rows')), 'the row now carries the page’s link');
    const n = (log().match(/CALENDLY EVENT TYPE CREATED/g) || []).length;
    const again = await save({ mentor: 'Guest Mentor', from: '2027-02-01', to: '2027-02-28', publish: 'TRUE' });
    ok(again.ok && /already exists/.test(again.note || '') && (log().match(/CALENDLY EVENT TYPE CREATED/g) || []).length === n, 'the same mentor added again: the existing page is used, not a second one');
    const linked = await save({ mentor: 'Linked Mentor', booking_url: 'https://calendly.com/embodied-philosophy/sahrdaya-upaya-1-1-with-mary', publish: 'TRUE' });
    ok(linked.ok && !linked.note && (log().match(/CALENDLY EVENT TYPE CREATED/g) || []).length === n, 'a row with a link makes nothing');
    await p.setViewportSize({ width: 390, height: 844 });
    ok((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'the note fits a phone');
    await p.screenshot({ path: path.join(OUT, 'mentor-pages.png'), fullPage: true });
  }
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
