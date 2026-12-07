// The replay video pipeline, off Make (replaces five Make scenarios):
//   "EP Zoom recording → trim + EP trailer (CloudConvert)"            → newRecordings()
//   "EP trimmed recording → Vimeo → Ops waiting list for Circle player" → checkJobs() (kind 'recording')
//   "Replays · daily check for late starts → auto-chop"                → lateStarts()
//   "Replay chop 1/2" (by hand) and "Replay chop 2/2"                  → chop() and checkJobs() (kind 'chop')
//
// How a session's recording travels:
//   1. Every 10 minutes Ops asks Zoom for the last two days' cloud recordings. One whose transcript is finished (for
//      every part) and that it hasn't seen is looked up on the website (/api/recordings/where): not a session on the
//      calendar → a note to Jacob in Motion; a session → the model reads the start of the transcript to find where the
//      session itself begins, and CloudConvert cuts the waiting-room time off, puts the EP trailer in front and joins
//      a second part if Zoom split the recording.
//   2. When CloudConvert has finished, the file goes to Vimeo (unlisted, the website's title, the branded thumbnail
//      for Meditation Mondays) and onto the Circle-player waiting list (lib/ops/recordingplayer.js), which posts it.
//   3. Once a day, the newest Vimeo uploads are checked for a late start (more than a minute of dead time after the
//      trailer); one is chopped and swapped into the same Vimeo video as a new version, so lessons keep working.
//      chop() does the same by hand for one video.
// The video editing itself stays on CloudConvert (an hour of video is too much for a web function); Ops only asks
// for it and checks on it. A dry run (reads Zoom, Vimeo and the website; no model, no CloudConvert, no writes) until
// VIDEO_PIPELINE=live, OPS_LIVE=1 and CLOUDCONVERT_API_KEY is set.
// Recordings that started before the moment it first ran live are left alone (Make looked after those).
import { adsQuery as q } from './adsdb';
import { recentRecordings, recordingFiles } from '../zoom';
import { where, addWaiting } from './recordingplayer';
import { createTask } from './motion';
import { jobsHere } from '../crongate';

const VIMEO = () => process.env.VIMEO_API_BASE || 'https://api.vimeo.com';
const CC = () => process.env.CLOUDCONVERT_API_BASE || 'https://api.cloudconvert.com';
const AI = () => (process.env.ANTHROPIC_BASE || 'https://api.anthropic.com').replace(/\/+$/, '');
const TRAILER = '1239848398';     // Vimeo: the EP trailer
const MODEL = 'claude-sonnet-5-5';
export const isLive = () => process.env.VIDEO_PIPELINE === 'live' && jobsHere() && !!process.env.CLOUDCONVERT_API_KEY;

let ready = null;
const ensure = () => (ready ||= q(`CREATE TABLE IF NOT EXISTS ops_video_jobs (
  key text PRIMARY KEY, kind text NOT NULL, job_id text NOT NULL DEFAULT '', data jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'waiting', created timestamptz NOT NULL DEFAULT now(), done_at timestamptz, note text NOT NULL DEFAULT '')`).catch(e => { ready = null; throw e; }));
const save = (key, kind, fields) => q(`INSERT INTO ops_video_jobs (key, kind, job_id, data, status, note, done_at) VALUES ($1, $2, $3, $4, $5, $6, $7)
  ON CONFLICT (key) DO UPDATE SET job_id = EXCLUDED.job_id, data = EXCLUDED.data, status = EXCLUDED.status, note = EXCLUDED.note, done_at = EXCLUDED.done_at`,
  [key, kind, fields.job_id || '', JSON.stringify(fields.data || {}), fields.status, fields.note || '', fields.done ? new Date().toISOString() : null]);
const today = () => new Date().toISOString().slice(0, 10);
const ymd = d => d.toISOString().slice(0, 10);

// ---- the services ----
async function vimeo(path, { method = 'GET', body, raw } = {}) {
  const res = await fetch(path.startsWith('http') ? path : VIMEO() + path, { method, cache: 'no-store', signal: AbortSignal.timeout(60000),
    headers: { Authorization: `Bearer ${process.env.VIMEO_TOKEN}`, Accept: 'application/vnd.vimeo.*+json;version=3.4', ...(raw ? { 'Content-Type': 'image/png' } : body ? { 'Content-Type': 'application/json' } : {}) },
    ...(raw ? { body: raw } : body ? { body: JSON.stringify(body) } : {}) });
  const j = await res.json().catch(() => ({}));
  return { status: res.status, body: j };
}
async function cc(path, { method = 'GET', body } = {}) {
  const res = await fetch(CC() + path, { method, cache: 'no-store', signal: AbortSignal.timeout(60000),
    headers: { Authorization: `Bearer ${process.env.CLOUDCONVERT_API_KEY}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`CloudConvert ${res.status}${j.message ? `: ${j.message}` : ''}`);
  return j.data || {};
}
const pickDownload = (list = [], order = ['720p']) => order.map(r => list.find(x => x.rendition === r)?.link).find(Boolean) || list[0]?.link || '';
async function trailer() {
  const r = await vimeo(`/videos/${TRAILER}?fields=duration,download`);
  if (r.status >= 300) throw new Error(`Vimeo trailer ${r.status}`);
  return { duration: Number(r.body.duration) || 0, link: pickDownload(r.body.download) };
}

// The model reads the opening of a transcript or captions and says where the session itself begins
export async function findStart(vtt, about) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  const prompt = `This is the opening of ${about}. Timestamps count from the start of the recording.\n\nRecordings usually begin with waiting-room time: silence, tech checks ("can you hear me?"), people greeting each other as they arrive, small talk, a host sorting out links, spotlight or screen sharing, or handing over to the teacher. Find the moment the session itself begins: when the teacher or host addresses the whole group to open it, e.g. "Hello everyone, welcome…", "Okay, let's begin", "Good morning, everyone", an opening chant, invocation or bell, or the first formal words of the session. A greeting to one late arrival, or a host handing over ("I'll leave you to it"), is not the start. If the session seems to start right at the beginning, give that time.\n\nReply with JSON only, no other text:\n{"start_seconds": <whole seconds from the start of the recording>, "timestamp": "H:MM:SS", "first_words": "<the first dozen or so words spoken at that point>", "confident": <true if the opening is clear, false if you are guessing>}\n\nTRANSCRIPT (first part):\n${String(vtt).slice(0, 30000)}`;
  const res = await fetch(`${AI()}/v1/messages`, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(60000),
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY.trim(), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 400, messages: [{ role: 'user', content: prompt }] }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`The model didn’t answer (${res.status})`);
  const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const a = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  return { start: Math.max(0, Math.round(Number(a.start_seconds) || 0)), confident: a.confident === true || a.confident === 'true', first_words: String(a.first_words || '').slice(0, 200) };
}

// ffmpeg for CloudConvert: from `cut` seconds into the main file, the trailer in front, a second part joined after
const V = i => `[${i}:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:-1:-1,setsar=1,fps=30,format=yuv420p`;
const A = i => `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`;
export function ffmpegArgs(cut, part2) {
  const ins = `-ss ${cut} -i /input/import-video/video.mp4 -i /input/import-trailer/trailer.mp4${part2 ? ' -i /input/import-part2/part2.mp4' : ''}`;
  const graph = [`${V(1)}[tv]`, `${V(0)}[sv]`, `${A(1)}[ta]`, `${A(0)}[sa]`, ...(part2 ? [`${V(2)}[sv2]`, `${A(2)}[sa2]`] : []),
    `[tv][ta][sv][sa]${part2 ? '[sv2][sa2]' : ''}concat=n=${part2 ? 3 : 2}:v=1:a=1[v][a]`].join(';');
  return `${ins} -filter_complex ${graph} -map [v] -map [a] -c:v libx264 -preset veryfast -crf 23 -c:a aac -b:a 128k -movflags +faststart /output/session.mp4`;
}
function jobBody(tag, src, trailerLink, cut, part2) {
  const tasks = { 'import-video': { operation: 'import/url', url: src, filename: 'video.mp4' }, 'import-trailer': { operation: 'import/url', url: trailerLink, filename: 'trailer.mp4' } };
  if (part2) tasks['import-part2'] = { operation: 'import/url', url: part2, filename: 'part2.mp4' };
  tasks.edit = { operation: 'command', input: Object.keys(tasks), engine: 'ffmpeg', command: 'ffmpeg', arguments: ffmpegArgs(cut, part2) };
  tasks['export-1'] = { operation: 'export/url', input: ['edit'] };
  return { tag, tasks };
}

// The video file for each part of a Zoom recording: the slides version where there is one, as Make chose
const PREFER = ['shared_screen_with_speaker_view', 'shared_screen_with_speaker_view(CC)', 'shared_screen_with_gallery_view', 'active_speaker'];
export function zoomParts(files = []) {
  const mp4 = files.filter(f => f.file_type === 'MP4');
  const starts = [...new Set(mp4.map(f => f.recording_start))].sort();
  return starts.map(s => { const here = mp4.filter(f => f.recording_start === s); return (PREFER.map(t => here.find(f => f.recording_type === t)).find(Boolean) || here[0]).download_url; });
}
export function transcriptReady(files = []) {
  const parts = new Set(files.filter(f => f.file_type === 'MP4').map(f => f.recording_start)).size;
  const done = files.filter(f => f.file_type === 'TRANSCRIPT' && (f.status || 'completed') === 'completed').length;
  return parts > 0 && done >= parts && !files.some(f => f.status === 'processing');
}
const withToken = (url, t) => `${url}${url.includes('?') ? '&' : '?'}access_token=${t}`;
const etLabel = iso => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const hms = s => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// The moment it first ran live: recordings that started before it were Make's
async function since() {
  const r = await q(`SELECT created FROM ops_video_jobs WHERE key = 'since'`);
  if (r[0]) return new Date(r[0].created);
  await q(`INSERT INTO ops_video_jobs (key, kind, status) VALUES ('since', 'marker', 'done') ON CONFLICT (key) DO NOTHING`);
  return new Date((await q(`SELECT created FROM ops_video_jobs WHERE key = 'since'`))[0].created);
}

// ---- 1. new Zoom recordings → trim job ----
export async function newRecordings({ dry = !isLive(), now = new Date(), limit = 3 } = {}) {
  const meetings = await recentRecordings(ymd(new Date(now - 2 * 864e5)), ymd(now));
  const out = { dry, recordings: meetings.length, ready: 0, started: 0, not_on_calendar: 0, failed: 0, results: [] };
  // seen: handled already. noted: not on the calendar last time (Jacob has his note; tried again in case the calendar was fixed)
  let seen = new Set(), noted = new Set(), from = new Date(0);
  if (!dry) {
    await ensure(); from = await since();
    for (const r of await q(`SELECT key, status FROM ops_video_jobs WHERE kind = 'recording'`)) (r.status === 'not on the calendar' ? noted : seen).add(r.key);
  }
  for (const m of meetings) {
    const key = `rec:${m.uuid}`, label = `${m.topic} (${etLabel(m.start_time)})`;
    if (seen.has(key) || /discovery/i.test(m.topic || '') || new Date(m.start_time) < from || !transcriptReady(m.recording_files)) continue;
    out.ready++;
    if (out.started + out.not_on_calendar + out.failed >= limit) break;
    try {
      const w = await where({ meeting_id: String(m.id), zoom_start: m.start_time, topic: m.topic });
      if (String(w.matched) !== 'true') {
        out.not_on_calendar++; out.results.push({ label, step: 'not on the calendar' });
        if (dry || noted.has(key)) continue;
        await createTask({ name: `Zoom recording not posted: ${label}`, due: today(), description: `A Zoom recording finished but wasn't processed, because it didn't match a session on the calendar sheet.\n\n- Meeting: ${m.topic} (ID ${m.id})\n- Started: ${etLabel(m.start_time)}\n- Why: ${w.reason || 'the website didn’t say'}\n- Recording in Zoom: ${m.share_url || ''}\n\nIf it should have been posted, add or fix the session on the calendar (date, time, Zoom link). It is then picked up again within 10 minutes, for two days after the session.` });
        await save(key, 'recording', { status: 'not on the calendar', data: { meeting_id: String(m.id), zoom_start: m.start_time } });
        continue;
      }
      if (dry) { out.results.push({ label, step: `would find the start and trim (${zoomParts(m.recording_files).length} part(s))` }); continue; }
      const files = await recordingFiles(m.uuid), token = files.download_access_token;
      const parts = zoomParts(files.recording_files), vtt = files.recording_files.find(f => f.file_type === 'TRANSCRIPT');
      const text = await (await fetch(withToken(vtt.download_url, token), { cache: 'no-store', signal: AbortSignal.timeout(60000) })).text();
      const s = await findStart(text, `a Zoom transcript (WebVTT) from a live session at Embodied Philosophy: ${w.programme || ''}, "${w.title || m.topic}"`);
      const cut = s.confident ? Math.max(0, s.start - 5) : 0, t = await trailer();
      const job = await cc('/v2/jobs', { method: 'POST', body: jobBody(`ep-recording|${m.id}|${m.start_time}|${cut}|${s.confident}`, withToken(parts[0], token), t.link, cut, parts[1] ? withToken(parts[1], token) : '') });
      await save(key, 'recording', { job_id: job.id, status: 'editing', data: { meeting_id: String(m.id), zoom_start: m.start_time, cut, confident: s.confident, label } });
      out.started++; out.results.push({ label, step: `trimming from ${hms(cut)}${s.confident ? '' : ' (unsure where it starts: kept the whole recording)'}` });
    } catch (e) { out.failed++; out.results.push({ label, step: 'failed', detail: String(e.message).slice(0, 160) }); }
  }
  return out;
}

// ---- 2. finished CloudConvert jobs → Vimeo ----
const exportOf = job => { const t = (job.tasks || []).find(x => x.name === 'export-1'); return t?.result?.files?.[0] || null; };
async function setThumb(uri, url) {
  try {
    const img = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    if (!img.ok) return;
    const slot = await vimeo(`${uri}/pictures`, { method: 'POST', body: { active: false } });
    if (slot.status >= 300) return;
    const put = await fetch(slot.body.link, { method: 'PUT', body: Buffer.from(await img.arrayBuffer()), headers: { 'Content-Type': 'image/png', Accept: 'application/vnd.vimeo.*+json;version=3.4' } });
    if (put.ok) await vimeo(slot.body.uri, { method: 'PATCH', body: { active: true } });
  } catch { /* the video matters, the picture doesn't */ }
}

export async function checkJobs({ dry = !isLive(), limit = 10 } = {}) {
  if (dry) return { dry, note: 'Dry run: CloudConvert jobs are only started and checked when live.' };
  await ensure();
  const rows = await q(`SELECT key, kind, job_id, data, created FROM ops_video_jobs WHERE status = 'editing' ORDER BY created LIMIT $1`, [limit]);
  const out = { dry, waiting: rows.length, done: 0, still_editing: 0, failed: 0, results: [] };
  for (const r of rows) {
    const d = r.data, label = d.label || r.key;
    try {
      const job = await cc(`/v2/jobs/${r.job_id}`);
      if (job.status === 'error') throw new Error(`CloudConvert couldn’t make it: ${(job.tasks || []).map(t => t.message).filter(Boolean)[0] || 'no reason given'}`);
      if (job.status !== 'finished') { out.still_editing++; continue; }
      const file = exportOf(job);
      if (!file?.url) throw new Error('CloudConvert finished without a file');
      if (r.kind === 'recording') {
        const w = await where(d);
        const up = await vimeo('/me/videos', { method: 'POST', body: { upload: { approach: 'pull', link: file.url, size: file.size || undefined }, name: w.vimeo_name || etLabel(d.zoom_start), privacy: { view: 'unlisted', embed: 'public', download: false, comments: 'nobody' } } });
        if (up.status >= 300) throw new Error(`Vimeo didn’t take it (${up.status})`);
        await addWaiting({ vimeo_uri: up.body.uri, vimeo_link: up.body.link, meeting_id: d.meeting_id, zoom_start: d.zoom_start, sess_label: etLabel(d.zoom_start), trim_label: hms(Number(d.cut) || 0), trim_sec: String(d.cut), confident: String(d.confident) });
        if (w.thumbnail_url) await setThumb(up.body.uri, w.thumbnail_url);
        await save(r.key, r.kind, { job_id: r.job_id, data: { ...d, vimeo_uri: up.body.uri }, status: 'on Vimeo', done: true });
      } else {
        const v = await vimeo(`/videos/${d.video_id}/versions`, { method: 'POST', body: { file_name: 'session-chopped.mp4', upload: { approach: 'pull', size: file.size || 1, link: file.url } } });
        if (v.status >= 300) throw new Error(`Vimeo didn’t take the new version (${v.status})`);
        await vimeo(`/videos/${d.video_id}/tags/ep-chopped`, { method: 'PUT' });
        await createTask({ name: `Replay chopped: ${d.name}`, due: today(), description: `This replay opened with ${hms(Number(d.start) || 0)} of waiting-room time, so it now starts 5 seconds before the session begins${d.first_words ? ` ("${d.first_words}")` : ''}, with the EP trailer back at the front. It's the same Vimeo video (a new version), so the Circle lesson or post keeps working.\n\n- Vimeo: https://vimeo.com/manage/videos/${d.video_id}\n- If the cut is wrong, restore the previous version in Vimeo (Video file → Versions).` }).catch(() => {});
        await save(r.key, r.kind, { job_id: r.job_id, data: d, status: 'swapped in', done: true });
      }
      out.done++; out.results.push({ label, step: r.kind === 'recording' ? 'on Vimeo, waiting for its Circle player' : 'new version on Vimeo' });
    } catch (e) {
      out.failed++; out.results.push({ label, step: 'failed', detail: String(e.message).slice(0, 160) });
      await save(r.key, r.kind, { job_id: r.job_id, data: d, status: 'failed', note: String(e.message).slice(0, 300), done: true });
      await createTask({ name: `Replay video not finished: ${label}`, due: today(), description: `${e.message}\n\nThe recording or replay wasn't changed. Ask Claude to run it through again, or post it by hand.` }).catch(() => {});
    }
  }
  return out;
}

// ---- 3. late starts on new Vimeo uploads, and chopping by hand ----
async function startChop(video, t, start, extra = {}) {
  const src = pickDownload(video.download, ['source', '1080p', '720p']);
  if (!src || !t.link) throw new Error('No download link from Vimeo');
  const id = String(video.uri).split('/').pop(), cut = Math.max(0, start - 5);
  const job = await cc('/v2/jobs', { method: 'POST', body: jobBody(`ep-chop|${id}|${cut}`, src, t.link, cut, '') });
  await save(`chop:${id}`, 'chop', { job_id: job.id, status: 'editing', data: { video_id: id, name: video.name, start, cut, label: video.name, ...extra } });
  return cut;
}

export async function lateStarts({ dry = !isLive(), now = new Date() } = {}) {
  const t = await trailer();
  const list = await vimeo('/me/videos?sort=date&direction=desc&per_page=30&fields=uri,name,duration,created_time,tags.name,download');
  if (list.status >= 300) throw new Error(`Vimeo ${list.status}`);
  let chopped = new Set();
  if (!dry) { await ensure(); chopped = new Set((await q(`SELECT key FROM ops_video_jobs WHERE kind = 'chop'`)).map(r => r.key)); }
  const fresh = (list.body.data || []).filter(v => Date.parse(v.created_time) > now - 3 * 864e5 && Number(v.duration) > 900
    && !(v.tags || []).some(x => x.name === 'ep-chopped') && !v.uri.endsWith(`/${TRAILER}`) && !chopped.has(`chop:${v.uri.split('/').pop()}`));
  const out = { dry, checked: fresh.length, late: 0, chopped: 0, failed: 0, results: [] };
  if (dry) { out.results = fresh.map(v => ({ label: v.name, step: 'would read its captions' })); return out; }
  for (const v of fresh) {
    try {
      const tracks = await vimeo(`${v.uri}/texttracks`);
      const link = tracks.body.data?.[0]?.link;
      if (!link) { out.results.push({ label: v.name, step: 'no captions yet' }); continue; }
      const vtt = await (await fetch(link, { cache: 'no-store', signal: AbortSignal.timeout(60000) })).text();
      const s = await findStart(vtt, `the automatic captions (WebVTT) of a recorded live online session at Embodied Philosophy ("${v.name}"). The video may open with a short branded EP trailer (about ${t.duration} seconds, music only, no speech), then the Zoom recording`);
      if (!s.confident || s.start <= t.duration + 60) { out.results.push({ label: v.name, step: 'starts on time' }); continue; }
      out.late++;
      const cut = await startChop(v, t, s.start, { first_words: s.first_words });
      out.chopped++; out.results.push({ label: v.name, step: `chopping from ${hms(cut)}` });
    } catch (e) { out.failed++; out.results.push({ label: v.name, step: 'failed', detail: String(e.message).slice(0, 160) }); }
  }
  return out;
}

// By hand: cut a video to start at `start` seconds (5 s earlier, the trailer in front)
export async function chop(videoId, start, { dry = !isLive() } = {}) {
  if (!/^\d+$/.test(String(videoId)) || !(Number(start) >= 0)) throw new Error('video (a Vimeo id) and start (seconds) are needed');
  const r = await vimeo(`/videos/${videoId}?fields=uri,name,duration,download`);
  if (r.status >= 300) throw new Error(`Vimeo ${r.status}`);
  if (dry) return { dry, video: r.body.name, would_cut_at: Math.max(0, Number(start) - 5) };
  await ensure();
  const cut = await startChop(r.body, await trailer(), Number(start));
  return { dry, video: r.body.name, cut };
}
