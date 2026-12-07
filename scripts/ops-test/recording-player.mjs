// Recordings → Circle player (lib/ops/recordingplayer.js) on an in-process database (PGlite) and a local stand-in for
// Vimeo, Circle, the website's /api/recordings/where and Motion. Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/recording-player.mjs
import assert from 'node:assert/strict';
import http from 'node:http';

const vimeo = { '/videos/111': 'complete', '/videos/222': 'in_progress', '/videos/333': 'complete', '/videos/444': 'complete' };
const whereFor = {
  m1: { matched: true, programme: 'Sādhana School', title: 'Open Session', row_id: 'E101', actions: [
    { type: 'post', space_id: 5, name: 'Recording · “Open” Session', slug: 'rec-open', topic_ids: [9] },
    { type: 'event', space_id: 5, event_id: 77, keep_text: 'Slides are below.' }] },
  m3: { matched: true, programme: 'Meditation Mondays', title: 'MM', row_id: 'E103', actions: [
    { type: 'lesson', space_id: 6, section_id: 61, name: 'Dec 7' }, { type: 'comment', post_id: 900 }] },
  m4: { matched: true, programme: 'Wisdom School', title: 'Broken', row_id: 'E104', actions: [{ type: 'post', space_id: 666, name: 'x', slug: 'x' }, { type: 'event', space_id: 666, event_id: 1 }] },
};
const calls = [], tasks = [];
let embedOk = true;
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString(), u = new URL(req.url, 'http://x');
  let body = null; try { body = raw ? JSON.parse(raw) : null; } catch {}
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  calls.push(`${req.method} ${u.pathname}`);
  if (u.pathname.startsWith('/vimeo/videos/')) { assert.equal(req.headers.authorization, 'Bearer vt'); const t = vimeo[u.pathname.slice(6)]; return json({ status: t === 'complete' ? 'available' : 'transcoding', transcode: { status: t } }); }
  if (u.pathname === '/site/api/recordings/where') { assert.equal(u.searchParams.get('key'), 'rk'); return json(whereFor[u.searchParams.get('meeting_id')] || { matched: false }); }
  if (u.pathname.startsWith('/circle/')) {
    assert.equal(req.headers.authorization, 'Bearer ct');
    const p = u.pathname.slice(7);
    if (p === '/embeds') return embedOk ? json({ sgid: 'SG-' + body.url.split('/').pop() }) : json({ message: 'not embeddable' }, 422);
    if (p === '/posts' && body.space_id === 666) return json({ message: 'space gone' }, 404);
    if (p === '/posts') { calls.push('POSTBODY ' + JSON.stringify(body)); return json({ post: { url: 'https://ss.embodiedphilosophy.com/c/hub/rec-open' } }); }
    if (p === '/course_lessons') return json({ id: 4242 });
    if (p === '/spaces/6') return json({ slug: 'meditation-pass' });
    if (p.startsWith('/events/')) { calls.push('EVENTBODY ' + JSON.stringify(body)); return json({}); }
    if (p === '/comments') return body.tiptap_body ? json({ message: 'embeds not allowed in comments' }, 422) : json({ id: 1 });
  }
  if (u.pathname === '/motion/workspaces') return json({ workspaces: [{ id: 'ws1' }] });
  if (u.pathname === '/motion/tasks') { tasks.push(body); return json({ id: 't' + tasks.length }); }
  json({ error: 'unexpected ' + u.pathname }, 500);
});
await new Promise(r => server.listen(0, r));
const B = `http://127.0.0.1:${server.address().port}`;
Object.assign(process.env, {
  ADS_TEST_DB: 'pglite', VIMEO_API_BASE: `${B}/vimeo`, VIMEO_TOKEN: 'vt', SITE_URL: `${B}/site`, RECORDINGS_KEY: 'rk',
  CIRCLE_API_BASE: `${B}/circle`, CIRCLE_API_TOKEN: 'ct', MOTION_API_KEY: 'mk',
});
delete process.env.RECORDING_PLAYER; delete process.env.OPS_LIVE; delete process.env.CALENDAR_SHEET_ID;
process.env.MOTION_BASE = `${B}/motion`;   // read when motion.js loads
const P = await import('../../lib/ops/recordingplayer.js');
const errs = []; const oe = console.error; console.error = (...a) => errs.push(a.join(' '));

const rec = (n, extra = {}) => ({ vimeo_uri: `/videos/${n}${n}${n}`, vimeo_link: `https://vimeo.com/${n}${n}${n}`, meeting_id: `m${n}`, zoom_start: '2026-12-06T15:00:00Z', sess_label: `Sun, Dec 6, 2026 #${n}`, trim_label: '0:02:13', trim_sec: '133', confident: 'true', ...extra });
await assert.rejects(P.addWaiting({ vimeo_uri: 'nope' }), /vimeo_uri/);
for (const n of [1, 2, 3, 4]) await P.addWaiting(rec(n));
await P.addWaiting(rec(1));   // sent twice: still one entry
assert.equal((await P.listRecordings()).length, 4);

// Dry run: reads Vimeo and the website, writes nothing anywhere
assert.equal(P.isLive(), false);
const d = await P.checkWaiting();
assert.equal(d.dry, true);
assert.equal(d.waiting, 4); assert.equal(d.still_waiting, 1);
assert.deepEqual(d.results.find(r => r.label.endsWith('#1')).actions, ['post', 'event']);
assert.ok(!calls.some(c => /circle|motion/.test(c)), 'dry run never calls Circle or Motion');
assert.ok((await P.listRecordings()).every(r => !r.posted_at), 'dry run posts nothing');

// Live
process.env.RECORDING_PLAYER = 'live'; process.env.OPS_LIVE = '1';
calls.length = 0;
const r = await P.checkWaiting();
assert.equal(r.dry, false);
assert.equal(r.posted, 2, 'two posted cleanly'); assert.equal(r.failed, 1, 'one posted with a problem'); assert.equal(r.still_waiting, 1);
// #1: post with the player, then the session page links to the post
const postBody = JSON.parse(calls.find(c => c.startsWith('POSTBODY ')).slice(9));
assert.deepEqual(postBody.tiptap_body.body.content[0], { type: 'embed', attrs: { sgid: 'SG-111' } });
assert.equal(postBody.name, 'Recording · “Open” Session'); assert.equal(postBody.skip_notifications, true);
const ev = JSON.parse(calls.find(c => c.startsWith('EVENTBODY ')).slice(10));
assert.match(ev.event.body, /href='https:\/\/ss\.embodiedphilosophy\.com\/c\/hub\/rec-open'.*Slides are below\./);
// #3: lesson address built from the course slug; comment refused with the player → falls back to a link
const list = await P.listRecordings();
const three = list.find(x => x.label.endsWith('#3'));
assert.equal(three.result.link, 'https://ss.embodiedphilosophy.com/c/meditation-pass/sections/61/lessons/4242');
assert.deepEqual(three.result.done, ['lesson', 'comment (link, Circle refused the player)']);
// #4: Circle refused the post → steps after it don't run, it isn't retried (posts once), the problem is kept
const four = list.find(x => x.label.endsWith('#4'));
assert.ok(four.posted_at && /refused the recording post/.test(four.result.error));
assert.ok(!calls.includes('PUT /circle/events/1'), 'no session-page link after a failed post');
// #2 still waiting on Vimeo, not posted, no alert yet (under 3 hours)
const two = list.find(x => x.label.endsWith('#2'));
assert.ok(!two.posted_at && /transcode in_progress/.test(two.last_check) && !two.alerted);
// Motion: one note per posted recording, nothing for the waiting one
assert.equal(tasks.length, 3);
assert.match(tasks[0].name, /^Recording posted · /);
assert.match(tasks.find(t => /Sādhana/.test(t.name)).description, /5 seconds before the opening words: 0:02:13/);

// Run again: nothing posts twice
calls.length = 0;
const again = await P.checkWaiting();
assert.equal(again.waiting, 1); assert.equal(again.posted, 0);
assert.ok(!calls.some(c => c.startsWith('POST /circle/posts')));

// Over 3 hours on Vimeo → one alert, then no more
const { adsQuery } = await import('../../lib/ops/adsdb.js');
await adsQuery(`UPDATE ops_recording_waiting SET created = now() - interval '4 hours' WHERE key = '222'`);
await P.checkWaiting(); await P.checkWaiting();
assert.equal(tasks.filter(t => /stuck in Vimeo processing/.test(t.name)).length, 1);

// Vimeo done but Circle won't make a player → stays waiting, never posts a plain link
vimeo['/videos/222'] = 'complete'; embedOk = false;
const n = tasks.length;
await P.checkWaiting();
assert.ok(!(await P.listRecordings()).find(x => x.key === '222').posted_at);
assert.equal(tasks.length, n, 'already alerted once, so no second note');

console.error = oe;
server.close();
console.log('recording player: all checks passed');
