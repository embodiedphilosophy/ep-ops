// Replay video pipeline (lib/ops/videopipeline.js) on an in-process database (PGlite) and a local stand-in for Zoom,
// the website's /api/recordings/where, the model, CloudConvert, Vimeo and Motion. Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/video-pipeline.mjs
import assert from 'node:assert/strict';
import http from 'node:http';

const now = new Date(), iso = d => new Date(d).toISOString().replace(/\.\d+Z$/, 'Z');
const mp4 = (start, type, url) => ({ file_type: 'MP4', recording_start: start, recording_type: type, download_url: url, status: 'completed' });
const vtt = url => ({ file_type: 'TRANSCRIPT', recording_start: '', download_url: url, status: 'completed' });
let started = iso(now - 3600e3);   // set after the first live run, so the pipeline's "since" doesn't skip them
const zoomMeetings = () => [
  // A two-part session on the calendar (slides version chosen for each part)
  { uuid: 'U1==', id: 111, topic: 'The Heart of Recognition', start_time: started, share_url: 'https://zoom/1', recording_files: [
    mp4('A', 'active_speaker', 'https://zoom/a1'), mp4('A', 'shared_screen_with_speaker_view', 'https://zoom/s1'), mp4('B', 'gallery_view', 'https://zoom/g2'), vtt('https://zoom/t1'), vtt('https://zoom/t2')] },
  // Not on the calendar
  { uuid: 'U2==', id: 222, topic: 'Team call', start_time: started, share_url: 'https://zoom/2', recording_files: [mp4('A', 'active_speaker', 'https://zoom/x'), vtt('https://zoom/tx')] },
  // Transcript still processing; a discovery call
  { uuid: 'U3==', id: 333, topic: 'Workshop', start_time: started, recording_files: [mp4('A', 'active_speaker', 'https://zoom/y'), { file_type: 'TRANSCRIPT', status: 'processing' }] },
  { uuid: 'U4==', id: 444, topic: 'Discovery call with someone', start_time: started, recording_files: [mp4('A', 'active_speaker', 'https://zoom/z'), vtt('https://zoom/tz')] },
];
const whereFor = { 111: { matched: true, programme: 'Sādhana School', title: 'Session 6', vimeo_name: 'Session 6 · 7 Dec', thumbnail_url: null } };
const aiAnswer = { start_seconds: 312, first_words: 'Welcome everyone', confident: true };
const jobs = {}, tasks = [], calls = [];
let jobN = 0;
const vimeoVideos = [
  { uri: '/videos/900', name: 'Late one', duration: 3600, created_time: iso(now - 864e5), tags: [], download: [{ rendition: '720p', link: 'https://v/900-720' }, { rendition: 'source', link: 'https://v/900-src' }] },
  { uri: '/videos/901', name: 'Already chopped', duration: 3600, created_time: iso(now - 864e5), tags: [{ name: 'ep-chopped' }], download: [] },
  { uri: '/videos/902', name: 'Short clip', duration: 300, created_time: iso(now - 864e5), tags: [], download: [] },
  { uri: '/videos/903', name: 'Old one', duration: 3600, created_time: iso(now - 9 * 864e5), tags: [], download: [] },
];

const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString(), u = new URL(req.url, 'http://x'), p = u.pathname;
  let body = null; try { body = raw ? JSON.parse(raw) : null; } catch {}
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (p === '/zoomauth/oauth/token') return json({ access_token: 'z', expires_in: 3600 });
  if (p === '/zoom/accounts/me/recordings') return json({ message: 'no scope' }, 403);   // falls back to the host
  if (p === '/zoom/users/me/recordings') return json({ meetings: zoomMeetings() });
  if (p.startsWith('/zoom/meetings/')) { const m = zoomMeetings().find(x => p.includes(encodeURIComponent(x.uuid))); return json({ ...m, download_access_token: 'DT' }); }
  if (p === '/site/api/recordings/where') return json(whereFor[u.searchParams.get('meeting_id')] || { matched: false, reason: 'no session at that time' });
  if (p === '/zoomfiles/t1' || p === '/vtt/900') { if (p === '/zoomfiles/t1') assert.equal(u.searchParams.get('access_token'), 'DT'); res.writeHead(200); return res.end('WEBVTT\n\n00:00:01 --> hello can you hear me'); }
  if (p === '/ai/v1/messages') { calls.push('ai'); assert.match(body.messages[0].content, /WEBVTT/); return json({ content: [{ type: 'text', text: JSON.stringify(aiAnswer) }] }); }
  if (p === '/cc/v2/jobs' && req.method === 'POST') { const id = 'J' + ++jobN; jobs[id] = { body, status: 'processing' }; calls.push(`cc start ${body.tag}`); return json({ data: { id, status: 'waiting' } }); }
  if (p.startsWith('/cc/v2/jobs/')) {
    const j = jobs[p.split('/').pop()];
    return json({ data: { status: j.status, tasks: j.status === 'finished' ? [{ name: 'export-1', result: { files: [{ url: 'https://cc/out.mp4', size: 99 }] } }] : [{ message: j.status === 'error' ? 'bad input' : null }] } });
  }
  if (p.startsWith('/vimeo/')) {
    const v = p.slice(6);
    if (v === '/videos/1239848398') return json({ duration: 12, download: [{ rendition: '720p', link: 'https://v/trailer-720' }] });
    if (v === '/me/videos' && req.method === 'GET') return json({ data: vimeoVideos });
    if (v === '/me/videos') { calls.push(`vimeo upload "${body.name}" ${body.privacy.view}`); return json({ uri: '/videos/555', link: 'https://vimeo.com/555' }); }
    if (v === '/videos/900/texttracks') return json({ data: [{ link: `${B}/vtt/900` }] });
    if (v === '/videos/900/versions') { calls.push(`vimeo new version 900 ${body.upload.link}`); return json({ uri: '/videos/900/versions/1' }); }
    if (v === '/videos/900/tags/ep-chopped') { calls.push('vimeo tag 900'); return json({}); }
    if (v === '/videos/900') return json(vimeoVideos[0]);
  }
  if (p === '/motion/workspaces') return json({ workspaces: [{ id: 'ws1' }] });
  if (p === '/motion/tasks') { tasks.push(body.name); return json({ id: 't' }); }
  json({ error: 'unexpected ' + p }, 500);
});
await new Promise(r => server.listen(0, r));
const B = `http://127.0.0.1:${server.address().port}`;
const orig = zoomMeetings;   // the files as Zoom lists them
Object.assign(process.env, {
  ADS_TEST_DB: 'pglite', ZOOM_API_BASE: `${B}/zoom`, ZOOM_OAUTH_BASE: `${B}/zoomauth`, ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c',
  SITE_URL: `${B}/site`, RECORDINGS_KEY: 'rk', ANTHROPIC_API_KEY: 'ak', ANTHROPIC_BASE: `${B}/ai`, CLOUDCONVERT_API_BASE: `${B}/cc`,
  VIMEO_API_BASE: `${B}/vimeo`, VIMEO_TOKEN: 'vt', MOTION_API_KEY: 'mk', MOTION_BASE: `${B}/motion`,
});
delete process.env.VIDEO_PIPELINE; delete process.env.OPS_LIVE; delete process.env.CLOUDCONVERT_API_KEY; delete process.env.ZOOM_HOST_EMAIL;
const P = await import('../../lib/ops/videopipeline.js');

// The pure parts
assert.deepEqual(P.zoomParts(orig()[0].recording_files), ['https://zoom/s1', 'https://zoom/g2'], 'slides version for part 1, whatever there is for part 2');
assert.equal(P.transcriptReady(orig()[0].recording_files), true);
assert.equal(P.transcriptReady(orig()[2].recording_files), false, 'a transcript still processing');
assert.match(P.ffmpegArgs(307, ''), /^-ss 307 -i \/input\/import-video\/video\.mp4 -i \/input\/import-trailer\/trailer\.mp4 -filter_complex .*\[tv\]\[ta\]\[sv\]\[sa\]concat=n=2:v=1:a=1\[v\]\[a\]/);
assert.match(P.ffmpegArgs(0, 'x'), /part2\.mp4.*\[sv2\]\[sa2\]concat=n=3/);

// Dry run: reads Zoom and the website, asks nothing, starts nothing, writes nothing
const d = await P.newRecordings();
assert.equal(d.dry, true); assert.equal(d.ready, 2, 'the two-part session and the team call (not the unfinished one or the discovery call)');
assert.equal(calls.length, 0, 'no model, no CloudConvert');
assert.equal(tasks.length, 0);
assert.equal((await P.lateStarts()).checked, 1, 'only the new, long, unchopped upload');
assert.equal((await P.checkJobs()).dry, true);

// Live (needs the CloudConvert key too)
Object.assign(process.env, { VIDEO_PIPELINE: 'live', OPS_LIVE: '1' });
assert.equal(P.isLive(), false, 'not live without the CloudConvert key');
process.env.CLOUDCONVERT_API_KEY = 'cck';
// The first live run marks the moment; recordings that started before it are Make's
const first = await P.newRecordings();
assert.equal(first.ready, 0, 'recordings from before Ops went live are left alone');
started = iso(Date.now() + 1000);
// Zoom's download links go to the stand-in from here on
const realFetch = globalThis.fetch;
globalThis.fetch = (url, init) => realFetch(String(url).replace('https://zoom/', `${B}/zoomfiles/`), init);

const r = await P.newRecordings();
assert.deepEqual([r.ready, r.started, r.not_on_calendar, r.failed], [2, 1, 1, 0], JSON.stringify(r.results));
const job = jobs.J1.body;
assert.match(job.tag, /^ep-recording\|111\|.+\|307\|true$/, 'cut 5 s before the opening');
assert.equal(job.tasks['import-video'].url, `https://zoom/s1?access_token=DT`);
assert.equal(job.tasks['import-part2'].url, `https://zoom/g2?access_token=DT`);
assert.equal(job.tasks['import-trailer'].url, 'https://v/trailer-720');
assert.deepEqual(tasks, ['Zoom recording not posted: Team call (' + new Date(started).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) + ')']);
// Again: nothing new, and no second note for the one not on the calendar
const again = await P.newRecordings();
assert.equal(again.started, 0); assert.equal(tasks.length, 1);

// CloudConvert still working → waits; finished → Vimeo + the Circle-player list
assert.equal((await P.checkJobs()).still_editing, 1);
jobs.J1.status = 'finished';
const c = await P.checkJobs();
assert.equal(c.done, 1);
assert.ok(calls.includes('vimeo upload "Session 6 · 7 Dec" unlisted'));
const { listRecordings } = await import('../../lib/ops/recordingplayer.js');
assert.equal((await listRecordings()).length, 1, 'on the Circle-player waiting list');
assert.equal((await P.checkJobs()).waiting, 0, 'done once');

// Late starts: 312 s > trailer 12 + 60 → chopped; finished → new version + tag + note
const ls = await P.lateStarts();
assert.deepEqual([ls.checked, ls.late, ls.chopped], [1, 1, 1]);
assert.match(jobs.J2.body.tag, /^ep-chop\|900\|307$/);
assert.equal(jobs.J2.body.tasks['import-video'].url, 'https://v/900-src', 'the source file where there is one');
assert.equal((await P.lateStarts()).checked, 0, 'not chopped twice');
jobs.J2.status = 'finished';
await P.checkJobs();
assert.ok(calls.includes('vimeo new version 900 https://cc/out.mp4')); assert.ok(calls.includes('vimeo tag 900'));
assert.ok(tasks.includes('Replay chopped: Late one'));

// By hand; and a CloudConvert failure tells Jacob
assert.deepEqual(await P.chop('900', 100, { dry: true }), { dry: true, video: 'Late one', would_cut_at: 95 });
await P.chop('900', 100);
jobs.J3.status = 'error';
const bad = await P.checkJobs();
assert.equal(bad.failed, 1); assert.ok(tasks.some(t => /^Replay video not finished/.test(t)));

server.close();
console.log('video pipeline: all checks passed');
process.exit(0);
