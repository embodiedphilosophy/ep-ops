// Recording → Circle player (replaces the Make scenario "EP recording → Circle player (waits for Vimeo, embed only,
// never a link)", which checked Make's own waiting list every 30 minutes).
// The Make scenario "EP trimmed recording → Vimeo" uploads each trimmed recording to Vimeo, then hands it here
// (POST /api/ops/recordings/waiting). Every 10 minutes this job looks at each waiting recording:
//   Vimeo still processing → note it; after 3 hours, one Motion alert
//   Vimeo done → Circle makes a player for it (an embed); no player yet → note it; after 3 hours, one Motion alert
//   player made → the website says where it goes (/api/recordings/where, read-only), it comes off the waiting list
//   (so it posts once), a note goes to Jacob in Motion, and each Circle step runs: a post (or the player swapped
//   into an existing link-only post), a lesson, a link on the session page, a comment on a pathway session page
//   → Event Details › Replay Status "circle" and Replay Link, which the dashboard's replay watch reads.
// Never posts a plain Vimeo link: the video always plays inside Circle.
// A dry run (reads Vimeo and the website only, writes nothing anywhere) until RECORDING_PLAYER=live and OPS_LIVE=1.
// Vercel: VIMEO_TOKEN (a Vimeo access token that can read the account's videos), RECORDINGS_KEY (the website's key
// for /api/recordings/where), CIRCLE_API_TOKEN, MOTION_API_KEY.
import { adsQuery as q } from './adsdb';
import { circleCall } from '../circle';
import { createTask } from './motion';
import { recordReplayStage } from './replays';
import { jobsHere } from '../crongate';

const VIMEO = () => process.env.VIMEO_API_BASE || 'https://api.vimeo.com';
const SITE = () => (process.env.SITE_URL || 'https://www.embodiedphilosophy.com').replace(/\/$/, '');
const CIRCLE_SITE = 'https://ss.embodiedphilosophy.com';
const ALERT_AFTER_MS = 3 * 3600e3;
export const isLive = () => process.env.RECORDING_PLAYER === 'live' && jobsHere();

let ready = null;
const ensure = () => (ready ||= q(`CREATE TABLE IF NOT EXISTS ops_recording_waiting (
  key text PRIMARY KEY, data jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(), alerted boolean NOT NULL DEFAULT false,
  last_check text NOT NULL DEFAULT '', posted_at timestamptz, result jsonb)`).catch(e => { ready = null; throw e; }));

const FIELDS = ['vimeo_uri', 'vimeo_link', 'meeting_id', 'zoom_start', 'sess_label', 'trim_label', 'trim_sec', 'confident', 'existing_post_id'];
// From Make, once the recording is on Vimeo. The key is the Vimeo video id; sending the same video again starts it over.
export async function addWaiting(input) {
  const data = Object.fromEntries(FIELDS.filter(k => input[k] != null && input[k] !== '').map(k => [k, String(input[k])]));
  if (!/^\/videos\/\d+$/.test(data.vimeo_uri || '')) throw new Error('vimeo_uri must look like /videos/123456');
  if (!/^https:\/\/\S+$/.test(data.vimeo_link || '')) throw new Error('vimeo_link must be the video’s web address');
  if (!data.meeting_id || !Date.parse(data.zoom_start || '')) throw new Error('meeting_id and zoom_start (ISO time) are needed');
  const key = data.vimeo_uri.split('/').pop();
  await ensure();
  await q(`INSERT INTO ops_recording_waiting (key, data, created, alerted, last_check, posted_at, result) VALUES ($1, $2, now(), false, 'uploaded, waiting for Vimeo', NULL, NULL)
    ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, created = now(), alerted = false, last_check = EXCLUDED.last_check, posted_at = NULL, result = NULL`, [key, JSON.stringify(data)]);
  return { key };
}

// For the dashboard: what's waiting, and what was posted lately
export async function listRecordings({ days = 14 } = {}) {
  await ensure();
  const rows = await q(`SELECT key, data, created, alerted, last_check, posted_at, result FROM ops_recording_waiting
    WHERE posted_at IS NULL OR posted_at > now() - ($1 || ' days')::interval ORDER BY coalesce(posted_at, created) DESC LIMIT 40`, [String(days)]);
  return rows.map(r => ({ key: r.key, label: r.data.sess_label || '', created: r.created, alerted: r.alerted, last_check: r.last_check, posted_at: r.posted_at, result: r.result }));
}

const stamp = () => `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const note = (key, text, extra = {}) => q(`UPDATE ops_recording_waiting SET last_check = $2${extra.alerted ? ', alerted = true' : ''} WHERE key = $1`, [key, `${stamp()}: ${text}`]);
const today = () => new Date().toISOString().slice(0, 10);

async function vimeoStatus(uri) {
  const res = await fetch(`${VIMEO()}${uri}?fields=status,transcode.status,is_playable`, { cache: 'no-store', signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${process.env.VIMEO_TOKEN}`, Accept: 'application/vnd.vimeo.*+json;version=3.4' } });
  const j = await res.json().catch(() => ({}));
  return { status: res.status, video: j.status || '', transcode: j.transcode?.status || '' };
}

export async function where(d) {
  const qs = new URLSearchParams({ key: process.env.RECORDINGS_KEY || '', meeting_id: d.meeting_id, start: d.zoom_start });
  const res = await fetch(`${SITE()}/api/recordings/where?${qs}`, { cache: 'no-store', signal: AbortSignal.timeout(60000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`The website couldn’t say where it goes (${res.status}${j.error ? `: ${j.error}` : ''})`);
  return j;
}

const embed = sgid => ({ type: 'doc', content: [{ type: 'embed', attrs: { sgid } }] });
const asLink = url => `<p><a href='${url}'>▶ Watch the recording</a></p>`;

// The Circle steps, in the website's order. stopOnHttpError as in Make: a failed post, lesson or session page stops the
// steps after it; a refused comment falls back to a link.
async function circleSteps(d, w, sgid) {
  let replayUrl = '';
  const done = [];
  const must = (r, what) => { if (r.status >= 300) { const e = new Error(`Circle refused the ${what} (${r.status}: ${String(r.body?.message || r.body?.error || '').slice(0, 150)})`); e.done = done; throw e; } return r.body; };
  for (const a of w.actions || []) {
    if (a.type === 'post' && !d.existing_post_id) {
      const b = must(await circleCall('/posts', { method: 'POST', body: { space_id: a.space_id, name: a.name, slug: a.slug, status: 'published', skip_notifications: true, is_comments_enabled: true, topics: a.topic_ids || [], tiptap_body: { body: embed(sgid) } } }), 'recording post');
      replayUrl = b.post?.url || b.url || replayUrl; done.push('post');
    } else if (a.type === 'post') {
      must(await circleCall(`/posts/${d.existing_post_id}`, { method: 'PUT', body: { space_id: a.space_id, skip_notifications: true, tiptap_body: { body: embed(sgid) } } }), 'player swap on the existing post');
      done.push('post (player swapped in)');
    } else if (a.type === 'lesson') {
      const b = must(await circleCall('/course_lessons', { method: 'POST', body: { section_id: a.section_id, name: a.name, status: 'published', is_comments_enabled: a.comments !== 'off', rich_text_body: { body: embed(sgid) } } }), 'replay lesson');
      const space = (await circleCall(`/spaces/${a.space_id}`)).body;
      replayUrl = `${CIRCLE_SITE}/c/${space.slug}/sections/${a.section_id}/lessons/${b.id || b.course_lesson?.id}`; done.push('lesson');
    } else if (a.type === 'event' && !d.existing_post_id) {
      must(await circleCall(`/events/${a.event_id}?space_id=${a.space_id}`, { method: 'PUT', body: { space_id: a.space_id, skip_notifications: true, event: { body: `${asLink(replayUrl)}<p>${a.keep_text || ''}</p>` } } }), 'session page link');
      done.push('session page');
    } else if (a.type === 'comment' && !d.existing_post_id) {
      const r = await circleCall('/comments', { method: 'POST', body: { post_id: a.post_id, skip_notifications: true, tiptap_body: { body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '▶ The recording of this session' }] }, { type: 'embed', attrs: { sgid } }] } } } });
      if (r.status >= 300) await circleCall('/comments', { method: 'POST', body: { post_id: a.post_id, skip_notifications: true, body: `<p><a href='${replayUrl}'>▶ Watch the recording of this session</a> (it plays inside Circle)</p>` } });
      done.push(r.status >= 300 ? 'comment (link, Circle refused the player)' : 'comment');
    }
  }
  return { replayUrl, done };
}

const postedNote = (d, w) => [
  `${w.title || 'The recording'} (${d.sess_label}) is on Vimeo and in Circle, with the video playing inside Circle.`, '',
  `- Vimeo: ${d.vimeo_link} (manage it at https://vimeo.com/manage${d.vimeo_uri})`,
  `- Circle: ${(w.actions || []).map(a => a.type).join(', ')} (${w.programme || 'unmatched'})${d.existing_post_id ? ' (replaced the old link-only post with the player)' : ''}`,
  `- Trim: ${d.confident === 'true' ? `the session starts this far into the Zoom recording, 5 seconds before the opening words: ${d.trim_label}` : 'NOT trimmed (the transcript didn’t show a clear start), so the full recording went up. Trim it in Vimeo if needed.'}`,
  '- Every video opens with the EP trailer.',
  ...((w.notes || []).length ? [`Check: ${w.notes.join(' ')}`] : []),
].join('\n');

async function alertOnce(r, name, description) {
  if (r.alerted || Date.now() - new Date(r.created).getTime() < ALERT_AFTER_MS) return false;
  await createTask({ name, due: today(), description });
  return true;
}

export async function checkWaiting({ dry = !isLive(), limit = 10 } = {}) {
  await ensure();
  const rows = await q(`SELECT key, data, created, alerted FROM ops_recording_waiting WHERE posted_at IS NULL ORDER BY created LIMIT $1`, [limit]);
  const out = { dry, waiting: rows.length, posted: 0, still_waiting: 0, failed: 0, results: [] };
  for (const r of rows) {
    const d = r.data, label = d.sess_label || r.key;
    try {
      const v = await vimeoStatus(d.vimeo_uri);
      if (v.transcode !== 'complete') {
        out.still_waiting++;
        out.results.push({ label, step: 'vimeo', detail: `Vimeo ${v.status}, ${v.video || '?'}, transcode ${v.transcode || '?'}` });
        if (dry) continue;
        const alerted = await alertOnce(r, `Recording stuck in Vimeo processing · ${label}`,
          `This recording was sent to Vimeo over 3 hours ago and Vimeo still hasn’t finished processing it (status: ${v.video}, transcode: ${v.transcode}). Nothing has been posted to Circle yet; it will post with the player as soon as Vimeo finishes.\n\n- Vimeo: ${d.vimeo_link} (https://vimeo.com/manage${d.vimeo_uri})`);
        await note(r.key, `Vimeo ${v.status}, status ${v.video}, transcode ${v.transcode}`, { alerted });
        continue;
      }
      if (dry) {
        const w = await where(d);
        out.results.push({ label, step: 'would post', programme: w.programme || 'unmatched', actions: (w.actions || []).map(a => a.type) });
        continue;
      }
      const e = await circleCall('/embeds', { method: 'POST', body: { url: d.vimeo_link } });
      const sgid = e.body?.sgid;
      if (!sgid) {
        out.still_waiting++;
        const alerted = await alertOnce(r, `Recording still waiting for a Circle player · ${label}`,
          `Vimeo has finished processing this recording, but Circle still won’t make a player for it after 3 hours, so nothing has been posted (the automation never posts a plain Vimeo link). It keeps trying every 10 minutes.\n\n- Vimeo: ${d.vimeo_link}\n- Circle’s last answer: ${e.status} ${JSON.stringify(e.body).slice(0, 500)}\n\nCheck the video’s embed privacy in Vimeo (it must allow embedding on ss.embodiedphilosophy.com), or ask Claude to look.`);
        await note(r.key, `Vimeo ready, Circle couldn’t make a player yet (${e.status}: ${JSON.stringify(e.body).slice(0, 300)})`, { alerted });
        out.results.push({ label, step: 'circle player', detail: `Circle ${e.status}` });
        continue;
      }
      const w = await where(d);
      // Off the waiting list first, so it posts once even if a step below fails
      await q(`UPDATE ops_recording_waiting SET posted_at = now(), last_check = $2 WHERE key = $1`, [r.key, `${stamp()}: posting`]);
      await createTask({ name: `Recording posted · ${w.programme || 'Unmatched'} · ${label}`, due: today(), description: postedNote(d, w) }).catch(err => console.error('Recording note to Motion failed', err.message));
      let steps, error = '';
      try { steps = await circleSteps(d, w, sgid); } catch (err) { steps = { replayUrl: '', done: err.done || [] }; error = err.message; }
      if (w.row_id && steps.replayUrl) await recordReplayStage(w.row_id, 'circle', steps.replayUrl, 'Ops (recording player)').catch(err => console.error('Replay status not saved', w.row_id, err.message));
      const result = { programme: w.programme || 'unmatched', done: steps.done, link: steps.replayUrl, ...(error ? { error } : {}) };
      await q(`UPDATE ops_recording_waiting SET result = $2, last_check = $3 WHERE key = $1`, [r.key, JSON.stringify(result), `${stamp()}: ${error ? `posted with a problem: ${error}` : 'posted'}`]);
      if (error) out.failed++; else out.posted++;
      out.results.push({ label, step: error ? 'posted with a problem' : 'posted', ...result });
    } catch (err) {
      out.failed++;
      out.results.push({ label, step: 'error', detail: String(err.message).slice(0, 200) });
      if (!dry) await note(r.key, `didn’t finish: ${String(err.message).slice(0, 200)}`).catch(() => {});
    }
  }
  return out;
}
