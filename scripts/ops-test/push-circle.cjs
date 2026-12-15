// Push to Circle from a Course Library entry (lib/ops/entrycircle.js): a program designed in Ops is built in Circle as a course (course
// space + draft lessons + live-sessions space) or a space (posts space + live-sessions space), hidden; pushing again keeps the names in
// step; a course can't silently become a space; Publish in Circle makes it visible. Circle writes go to the mock only.
// Needs Circle writes on in the mock: source env.sh, export CIRCLE_EVENT_SYNC=live MOCK_CIRCLE_WRITES=1, then start mock + app
// (as circle.cjs). Then: node scripts/ops-test/push-circle.cjs
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/lib/node_modules'] }));
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
const log = () => fs.readFileSync(path.join(OUT, 'mock.log'), 'utf8');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), ...(who ? [who] : [])]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: as(), url: U }]);   // the director
  const post = (u, data) => ctx.request.post(U + u, { data }).then(async r => ({ status: r.status(), ...(await r.json().catch(() => ({}))) }));
  const lib = data => post('/api/ops/library', data);

  const prog = await post('/api/ops/program', { action: 'create', name: 'Pushing to Circle', track: 'EVENT', start: day(35), count: 2, every: 'weekly' });
  const id = prog.series;
  ck('a program and its entry to start from', prog.ok && !!id, JSON.stringify(prog).slice(0, 200));

  const none = await lib({ action: 'push_circle', id });
  ck('without course or space, Push to Circle asks for it first', none.status === 400 && /course or a space first/.test(none.error), none.error);

  await lib({ action: 'save', id, changes: { circle_home: 'course' } });
  const writes0 = (log().match(/CIRCLE WRITE/g) || []).length;
  const built = await lib({ action: 'push_circle', id });
  ck('as a course: a hidden course space, its live-sessions space and draft lessons', built.status === 200 && built.done.some(d => /Made the course space “Pushing to Circle” \(hidden, and kept out of Circle’s sidebar/.test(d)) && built.done.some(d => /Live sessions/.test(d)) && built.done.some(d => /draft lesson/.test(d)), JSON.stringify(built.done || built.error));
  ck('…and it says members can’t see it yet', built.done.some(d => /can’t see it yet/.test(d)));
  ck('…the entry now carries its Circle course space', !!built.offering?.circle_course_id);
  ck('…Circle got the writes (in the mock)', (log().match(/CIRCLE WRITE/g) || []).length > writes0);

  await lib({ action: 'save', id, changes: { title: 'Pushing to Circle, renamed' } });
  const again = await lib({ action: 'push_circle', id });
  ck('pushing again keeps the names in step instead of building twice', again.status === 200 && again.done.some(d => /Named the course space “Pushing to Circle, renamed”/.test(d)) && !again.done.some(d => /Made the/.test(d)), JSON.stringify(again.done || again.error));

  await lib({ action: 'save', id, changes: { circle_home: 'space' } });
  const swap = await lib({ action: 'push_circle', id });
  ck('a course can’t quietly become a space', swap.status === 400 && /built in Circle as a course/.test(swap.error), swap.error);
  await lib({ action: 'save', id, changes: { circle_home: 'course' } });

  const pub = await lib({ action: 'publish_circle', id });
  ck('Publish in Circle makes it visible and publishes the lessons', pub.status === 200 && (pub.done || []).some(d => /open to their members/.test(d)), JSON.stringify(pub).slice(0, 300));

  // A program set up as a space
  const prog2 = await post('/api/ops/program', { action: 'create', name: 'A Gathering Space', track: 'EVENT', start: day(36), count: 2, every: 'weekly' });
  await lib({ action: 'save', id: prog2.series, changes: { circle_home: 'space' } });
  const sp = await lib({ action: 'push_circle', id: prog2.series });
  ck('as a space: a hidden space for members and a live-sessions space, no lessons', sp.status === 200 && sp.done.some(d => /Made the space “A Gathering Space” \(hidden, and kept out of Circle’s sidebar/.test(d)) && !sp.done.some(d => /lesson/.test(d)) && !!sp.offering?.circle_space_id, JSON.stringify(sp.done || sp.error));
  const pub2 = await lib({ action: 'publish_circle', id: prog2.series });
  ck('publishing a space makes its spaces visible', pub2.status === 200 && (pub2.done || []).some(d => /Spaces open to their members/.test(d)), JSON.stringify(pub2).slice(0, 300));

  const early = await lib({ action: 'publish_circle', id: (await post('/api/ops/program', { action: 'create', name: 'Not Built Yet', track: 'EVENT', start: day(37), count: 1, every: 'weekly' })).series });
  ck('publishing before pushing says to push first', early.status === 400 && /Push it to Circle first/.test(early.error), early.error);

  // The form
  const p = await ctx.newPage();
  await p.goto(U + `/ops/programs/library/${id}`);
  await p.getByRole('button', { name: 'Push to Circle' }).waitFor({ timeout: 10000 }).catch(() => {});
  ck('the entry’s form has Push to Circle and Publish in Circle', await p.getByRole('button', { name: 'Push to Circle' }).count() === 1 && await p.getByRole('button', { name: 'Publish in Circle' }).count() === 1);
  ck('…and says what Push to Circle will do', /brought in step with this title/.test(await p.locator('section[aria-labelledby="basics"]').innerText()));

  // Someone who edits the site but not events (Carolyn, social) can't change Circle
  const s = await b.newContext(); await s.addCookies([{ name: 'ep_ops', value: as('carolyn' + '@example.com'), url: U }]);
  const r = await s.request.post(U + '/api/ops/library', { data: { action: 'push_circle', id } });
  ck('someone who can’t edit events can’t push to Circle', [401, 403].includes(r.status()), String(r.status()));
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
