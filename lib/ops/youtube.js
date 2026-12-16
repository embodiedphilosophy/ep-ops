// YouTube Studio: weekly Vimeo → YouTube proposals, the cuts the pipeline makes from them, and what was published.
// The heavy work (transcripts, picking the stretch, ffmpeg, thumbnails, the YouTube upload) runs in the separate
// GitHub repo embodiedphilosophy/ep-youtube-pipeline (GitHub Actions). Ops only keeps the records, shows them and
// fires the worker (repository_dispatch). The worker talks back through /api/youtube/* (Bearer OPS_PIPELINE_SECRET).
//
// Records live in the dashboard's Neon database (table ops_youtube, made on first use), like the Course Library.
// Without DATABASE_URL (local tests only) they live in memory, so a test run never touches a real database.
import crypto from 'crypto';
import { neon } from '@neondatabase/serverless';
import { loadCalendar, loadTeam } from '../calendar';
import { todayET } from '../events';
import { listTasks, createTask, completeTask, taskBackend } from './taskstore';

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sqlFn = null;
const sql = () => (sqlFn ||= neon(url()));
export const persistent = () => !!url();
const mem = (globalThis.__epYouTube ||= new Map());

let ready = null;
function ensure() {
  if (!url()) return Promise.resolve();
  return (ready ||= (async () => {
    const q = sql();
    await q`CREATE TABLE IF NOT EXISTS ops_youtube (
      id text PRIMARY KEY,
      kind text NOT NULL,
      status text NOT NULL DEFAULT '',
      data jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`CREATE INDEX IF NOT EXISTS ops_youtube_kind ON ops_youtube (kind, status)`;
  })().catch(e => { ready = null; throw e; }));
}

export const SERIES = ['CHITHEADS', 'Sādhana School', 'Wisdom School', 'Embodied Philosophy'];
export const PRIVACY = ['private', 'unlisted', 'public'];
const newId = p => p + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const now = () => new Date().toISOString();

async function all(kind) {
  await ensure();
  const rows = url() ? (await sql()`SELECT data FROM ops_youtube WHERE kind = ${kind} ORDER BY created_at`).map(r => r.data)
    : [...mem.values()].filter(d => d.kind === kind);
  return rows;
}
async function get(id) {
  await ensure();
  return (url() ? (await sql()`SELECT data FROM ops_youtube WHERE id = ${id}`)[0]?.data : mem.get(id)) || null;
}
async function put(rec) {
  await ensure();
  const data = { ...rec, updated_at: now() };
  if (url()) await sql()`INSERT INTO ops_youtube (id, kind, status, data, created_at, updated_at)
    VALUES (${data.id}, ${data.kind}, ${data.status || ''}, ${JSON.stringify(data)}::jsonb, ${data.created_at || now()}, now())
    ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, data = EXCLUDED.data, updated_at = now()`;
  else mem.set(data.id, data);
  return data;
}

export const listProposals = () => all('proposal');
export const listCuts = () => all('cut');
export const getProposal = async id => { const r = await get(id); return r?.kind === 'proposal' ? r : null; };
export const getCut = async id => { const r = await get(id); return r?.kind === 'cut' ? r : null; };

// ---------- what the worker reads ----------

// Vimeo videos that must not be proposed again: published or skipped (the rule), plus anything still on its way
// (approved, being cut, waiting for review) so the same talk isn't proposed twice. A proposal nobody acted on can
// come back in a later week.
export async function usedVimeoIds() {
  const [ps, cs] = await Promise.all([listProposals(), listCuts()]);
  const ids = new Set();
  for (const p of ps) if (p.status !== 'proposed') ids.add(String(p.vimeo_id));
  for (const c of cs) if (c.source_vimeo_id) ids.add(String(c.source_vimeo_id));
  return [...ids].filter(Boolean);
}

// Programs starting in the next ~10 weeks on the Master Schedule, one row per program (first session), so the
// proposals can favour talks that seed interest in them.
export async function upcomingPrograms({ weeks = 10 } = {}) {
  const today = todayET();
  const until = new Date(Date.parse(today + 'T12:00:00Z') + weeks * 7 * 864e5).toISOString().slice(0, 10);
  const cal = await loadCalendar().catch(() => []);
  const seen = new Map();
  for (const e of cal.sort((a, b) => a.date.localeCompare(b.date))) {
    if (e.date < today || e.date > until) continue;
    const name = e.program_name || e.series || e.title;
    const key = String(name).toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.set(key, { title: e.program_name || e.title, start: e.date, summary: String(e.summary || e.note || '').slice(0, 400) });
  }
  return [...seen.values()];
}

// ---------- what the worker writes ----------

const num = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const str = v => (v === null || v === undefined ? '' : String(v));
const list = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(s => String(s).trim()).filter(Boolean);

// POST /proposals: the week's five. A video that already has an open proposal is refreshed, not duplicated.
export async function addProposals({ week_of, proposals = [] }) {
  if (!Array.isArray(proposals) || !proposals.length) throw new Error('No proposals sent');
  const week = str(week_of).slice(0, 10) || todayET();
  const existing = await listProposals();
  const out = [];
  for (const p of proposals) {
    if (!p?.vimeo_id) continue;
    const vid = String(p.vimeo_id);
    const open = existing.find(x => String(x.vimeo_id) === vid && x.status === 'proposed');
    const fields = {
      week_of: week, vimeo_id: vid, title: str(p.title), link: str(p.link), duration_sec: num(p.duration_sec), plays: num(p.plays),
      picture: str(p.picture), teacher: str(p.teacher), angle: str(p.angle), reason: str(p.reason),
    };
    out.push(await put(open ? { ...open, ...fields } : { id: newId('yp_'), kind: 'proposal', status: 'proposed', created_at: now(), series: '', ...fields }));
  }
  await taskFor('week', week, `YouTube: ${out.length} new video idea${out.length === 1 ? '' : 's'} to approve or skip`,
    `This week's proposals from the Vimeo archive are in Ops → YouTube. Approve the ones worth cutting for YouTube; skip the rest.`);
  return out;
}

// Fields staff can change on a cut. Once someone edits one, a later re-cut from the worker doesn't overwrite it.
export const EDITABLE = ['yt_title', 'yt_description', 'yt_tags', 'hashtags', 'thumb_headline', 'thumb_accent', 'privacy', 'publish_at', 'playlist_id', 'teacher', 'series'];

// POST /cuts: a finished cut (or a re-cut of one already made for this proposal, which keeps staff edits)
export async function addCut(b) {
  const proposal = b.proposal_id ? await getProposal(b.proposal_id) : null;
  const cuts = await listCuts();
  const prior = b.proposal_id ? cuts.find(c => c.proposal_id === b.proposal_id && c.status !== 'published') : null;
  const media = {
    proposal_id: str(b.proposal_id) || null, source_vimeo_id: str(b.source_vimeo_id || proposal?.vimeo_id), source_link: str(b.source_link || proposal?.link),
    cut_vimeo_id: str(b.cut_vimeo_id), cut_link: str(b.cut_link), start_sec: num(b.start_sec), end_sec: num(b.end_sec), duration_sec: num(b.duration_sec),
    why: str(b.why), opening_lines: str(b.opening_lines), source_title: proposal?.title || str(b.source_title),
  };
  const offered = {
    yt_title: str(b.yt_title).slice(0, 100), yt_description: str(b.yt_description), yt_tags: list(b.yt_tags), hashtags: list(b.hashtags),
    thumb_headline: str(b.thumb_headline), thumb_accent: str(b.thumb_accent), teacher: str(b.teacher || proposal?.teacher), series: str(b.series || proposal?.series),
  };
  let cut;
  if (prior) {
    const keep = new Set(prior.edited || []);
    const fresh = Object.fromEntries(Object.entries(offered).filter(([k]) => !keep.has(k)));
    cut = await put({ ...prior, ...media, ...fresh, status: 'review', thumb_pending: true, recut_at: now(), error: '' });
  } else {
    cut = await put({
      id: newId('yc_'), kind: 'cut', status: 'review', created_at: now(), ...media, ...offered,
      thumbnail_url: '', thumb_pending: true, privacy: 'private', publish_at: '', publish_local: null, playlist_id: '', edited: [],
      youtube_id: '', youtube_url: '', published_at: '',
    });
    await taskFor('cut', cut.id, `YouTube: review the cut of “${cut.source_title || cut.yt_title || 'a video'}”`,
      `A 15–20 minute cut is ready in Ops → YouTube → Review queue. Check the stretch, title and thumbnail, then push it to YouTube.`);
  }
  if (proposal) await put({ ...proposal, status: 'ready', cut_id: cut.id, error: '' });
  return cut;
}

// What GET /cuts/{id} returns to the worker (staff edits already applied)
export const forWorker = c => ({
  cut_id: c.id, proposal_id: c.proposal_id, source_vimeo_id: c.source_vimeo_id, source_link: c.source_link, cut_vimeo_id: c.cut_vimeo_id,
  start_sec: c.start_sec, end_sec: c.end_sec, duration_sec: c.duration_sec, why: c.why, opening_lines: c.opening_lines,
  teacher: c.teacher, series: c.series, yt_title: c.yt_title, yt_description: c.yt_description, yt_tags: c.yt_tags || [], hashtags: c.hashtags || [],
  thumb_headline: c.thumb_headline, thumb_accent: c.thumb_accent, thumbnail_url: c.thumbnail_url || '',
  privacy: c.privacy || 'private', publish_at: c.publish_at || '', playlist_id: c.playlist_id || '', status: c.status,
});

// POST /cuts/{id}/thumbnail: the JPEG goes to Vercel Blob; its public address is kept on the cut
export async function saveThumbnail(id, file, { thumb_headline, thumb_accent } = {}) {
  const cut = await getCut(id);
  if (!cut) throw new Error('No such cut');
  if (!file || typeof file.arrayBuffer !== 'function') throw new Error('Send the thumbnail as a file field called "file"');
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.length || bytes.length > 4 * 1024 * 1024) throw new Error('The thumbnail must be a JPEG under 4 MB');
  let thumbnail_url;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put: blobPut } = await import('@vercel/blob');
    thumbnail_url = (await blobPut(`youtube/thumbs/${id}.jpg`, bytes, { access: 'public', addRandomSuffix: true, contentType: 'image/jpeg' })).url;
  } else if (!persistent()) {
    thumbnail_url = `data:image/jpeg;base64,${bytes.toString('base64')}`;   // local tests only
  } else throw new Error('Thumbnail storage isn’t connected (BLOB_READ_WRITE_TOKEN)');
  const next = { ...cut, thumbnail_url, thumb_pending: false, thumbs: [...(cut.thumbs || []), { url: thumbnail_url, at: now() }].slice(-6) };
  if (thumb_headline !== undefined && thumb_headline !== null && thumb_headline !== '') next.thumb_headline = String(thumb_headline);
  if (thumb_accent !== undefined && thumb_accent !== null) next.thumb_accent = String(thumb_accent);
  if (next.status === 'rethumbing' || next.status === 'recutting') next.status = 'review';
  return put(next);
}

// POST /cuts/{id}/published
export async function markPublished(id, { youtube_id, youtube_url }) {
  const cut = await getCut(id);
  if (!cut) throw new Error('No such cut');
  if (!youtube_id) throw new Error('youtube_id is missing');
  const out = await put({ ...cut, status: 'published', youtube_id: String(youtube_id), youtube_url: str(youtube_url) || `https://youtu.be/${youtube_id}`, published_at: now(), error: '' });
  if (cut.proposal_id) { const p = await getProposal(cut.proposal_id); if (p) await put({ ...p, status: 'published' }); }
  await closeTask('cut', id);
  return out;
}

// ---------- what staff do (app/api/ops/youtube) ----------

// start_sec / end_sec (optional, Dec 2026): the stretch staff chose when approving. Without them the pipeline picks the best 15–20 minutes.
export async function approve(id, { teacher, series, start_sec, end_sec }, who) {
  const p = await getProposal(id);
  if (!p) throw new Error('That proposal is gone');
  if (p.status !== 'proposed' && p.status !== 'skipped') throw new Error('Already approved');
  if (series && !SERIES.includes(series)) throw new Error('Pick a series from the list');
  const s = num(start_sec), e = num(end_sec), chose = s !== null || e !== null;
  if (chose) {
    if (s === null || e === null || s < 0 || e <= s) throw new Error('The out time has to come after the in time');
    if (e - s < 60) throw new Error('That’s under a minute. Check the in and out times.');
    if (p.duration_sec && e > p.duration_sec + 1) throw new Error(`The talk is only ${Math.floor(p.duration_sec / 60)} minutes long. Check the out time.`);
  }
  const next = { ...p, teacher: str(teacher ?? p.teacher).trim(), series: series || p.series || '', status: 'producing', approved_by: who, approved_at: now(), fired_at: now(), error: '',
    asked_start: chose ? s : null, asked_end: chose ? e : null };
  // Sent as strings: the worker drops a bare 0 (a start at the very beginning)
  await dispatch('produce', { vimeo_id: p.vimeo_id, proposal_id: p.id, teacher: next.teacher, series: next.series, start: chose ? String(s) : null, end: chose ? String(e) : null });
  const out = await put(next);
  await weekDone(p.week_of);
  return out;
}

export async function skip(id, who, undo = false) {
  const p = await getProposal(id);
  if (!p) throw new Error('That proposal is gone');
  if (!undo && p.status !== 'proposed') throw new Error('Only a proposal that hasn’t been approved can be skipped');
  const out = await put({ ...p, status: undo ? 'proposed' : 'skipped', skipped_by: undo ? '' : who, skipped_at: undo ? '' : now(), restored_at: undo ? now() : '' });
  await weekDone(p.week_of);
  return out;
}

// Fire the produce job again for a proposal that seems stuck (the worker never reported back)
export async function retry(id, who) {
  const p = await getProposal(id);
  if (!p || p.status !== 'producing') throw new Error('Nothing to retry');
  const has = p.asked_start !== null && p.asked_start !== undefined && p.asked_end !== null && p.asked_end !== undefined;
  await dispatch('produce', { vimeo_id: p.vimeo_id, proposal_id: p.id, teacher: p.teacher, series: p.series, start: has ? String(p.asked_start) : null, end: has ? String(p.asked_end) : null });
  return put({ ...p, fired_at: now(), retried_by: who });
}

// New York date + time → the UTC timestamp YouTube wants for a scheduled release
export function nyToUtc(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(time || '')) return '';
  const [y, m, d] = date.split('-').map(Number), [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(guess)).map(p => [p.type, p.value]));
  const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return new Date(guess + (guess - wall)).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

// Save staff edits. changes: any of EDITABLE, plus publish_date / publish_time (New York) for a scheduled release.
export async function saveCut(id, changes = {}, who) {
  const cut = await getCut(id);
  if (!cut) throw new Error('That cut is gone');
  if (cut.status === 'published') throw new Error('Already on YouTube. Change it in YouTube Studio.');
  const next = { ...cut }, edited = new Set(cut.edited || []);
  for (const k of EDITABLE) {
    if (!(k in changes) || k === 'publish_at') continue;
    let v = changes[k];
    if (k === 'yt_tags' || k === 'hashtags') v = list(v).map(t => k === 'hashtags' && !t.startsWith('#') ? '#' + t.replace(/\s+/g, '') : t);
    else v = str(v);
    if (k === 'privacy' && !PRIVACY.includes(v)) throw new Error('Privacy must be private, unlisted or public');
    if (k === 'series' && v && !SERIES.includes(v)) throw new Error('Pick a series from the list');
    if (JSON.stringify(v) !== JSON.stringify(cut[k])) { next[k] = v; edited.add(k); }
  }
  if ('publish_date' in changes || 'publish_time' in changes) {
    const date = str(changes.publish_date), time = str(changes.publish_time) || '09:00';
    if (!date) { next.publish_at = ''; next.publish_local = null; }
    else {
      const at = nyToUtc(date, time);
      if (!at) throw new Error('Use a date and a time for the scheduled release');
      next.publish_at = at; next.publish_local = { date, time };
    }
    edited.add('publish_at');
  }
  next.edited = [...edited]; next.edited_by = who; next.edited_at = now();
  return put(next);
}

export function problems(c) {
  const out = [];
  if (!c.yt_title?.trim()) out.push('Add a YouTube title.');
  if ((c.yt_title || '').length > 100) out.push('The title is over YouTube’s 100 characters.');
  if ((c.yt_description || '').length > 5000) out.push('The description is over YouTube’s 5,000 characters.');
  if (/[<>]/.test((c.yt_title || '') + (c.yt_description || ''))) out.push('YouTube doesn’t allow < or > in titles and descriptions.');
  if ((c.yt_tags || []).join(',').length > 500) out.push('The tags are over YouTube’s 500 characters in all.');
  if (!c.thumbnail_url) out.push('The thumbnail hasn’t arrived yet.');
  if (!c.cut_vimeo_id) out.push('The cut hasn’t arrived on Vimeo yet.');
  if (c.publish_at && Date.parse(c.publish_at) < Date.now() + 15 * 60e3) out.push('The scheduled time has to be at least 15 minutes from now.');
  return out;
}

export async function rethumb(id, changes, who) {
  const cut = await saveCut(id, changes, who);
  await dispatch('thumb', { vimeo_id: cut.source_vimeo_id, cut_id: cut.id, headline: cut.thumb_headline, accent: cut.thumb_accent });
  return put({ ...cut, status: 'rethumbing', fired_at: now() });
}

export async function recut(id, { start_sec, end_sec }, who) {
  const cut = await getCut(id);
  if (!cut) throw new Error('That cut is gone');
  if (cut.status === 'published') throw new Error('Already on YouTube');
  const s = num(start_sec), e = num(end_sec);
  if (s === null || e === null || s < 0 || e <= s) throw new Error('The end has to come after the start');
  if (e - s < 60) throw new Error('That’s under a minute. Check the in and out times.');
  // Sent as strings: the worker drops a bare 0 (a start at the very beginning)
  await dispatch('produce', { vimeo_id: cut.source_vimeo_id, proposal_id: cut.proposal_id, teacher: cut.teacher, series: cut.series, start: String(s), end: String(e) });
  return put({ ...cut, status: 'recutting', asked_start: s, asked_end: e, fired_at: now(), recut_by: who });
}

export async function publish(id, changes, who) {
  const cut = changes && Object.keys(changes).length ? await saveCut(id, changes, who) : await getCut(id);
  if (!cut) throw new Error('That cut is gone');
  if (cut.status === 'published') throw new Error('Already on YouTube');
  if (cut.status !== 'review') throw new Error('Wait until the new cut or thumbnail has arrived');
  const bad = problems(cut);
  if (bad.length) throw new Error(bad.join(' '));
  await dispatch('publish', { cut_id: cut.id });
  return put({ ...cut, status: 'publishing', fired_at: now(), pushed_by: who });
}

// ---------- the worker (GitHub Actions, repository_dispatch) ----------

export const dispatchConfigured = () => !!process.env.GITHUB_PIPELINE_TOKEN;
export async function dispatch(event_type, client_payload) {
  if (!dispatchConfigured()) throw new Error('The YouTube pipeline isn’t connected yet (GITHUB_PIPELINE_TOKEN on the ep-ops project).');
  const base = (process.env.GITHUB_API_BASE || 'https://api.github.com').replace(/\/$/, '');
  const repo = process.env.GITHUB_PIPELINE_REPO || 'embodiedphilosophy/ep-youtube-pipeline';
  const r = await fetch(`${base}/repos/${repo}/dispatches`, {
    method: 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${process.env.GITHUB_PIPELINE_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
    body: JSON.stringify({ event_type, client_payload }),
  });
  if (!r.ok) throw new Error(`GitHub didn’t start the job (${r.status}). Check GITHUB_PIPELINE_TOKEN can write to ${repo}.`);
}

// ---------- the task list ----------
// One task per week of proposals and one per cut, for the directors and anyone with the Media or YouTube role.
// Tagged [yt:week:<date>] / [yt:cut:<id>] so they're made once and closed when the work is done.
async function owners() {
  const team = await loadTeam().catch(() => []);
  return [...new Set(team.filter(t => t.director || t.roles.some(r => /^(media|youtube)$/i.test(r))).map(t => t.name))];
}
async function taskFor(kind, key, name, text) {
  if (taskBackend() !== 'database') return;   // tasks only live in the database (local tests have none)
  try {
    const tag = `[yt:${kind}:${key}]`;
    if ((await listTasks({ fresh: true })).some(t => t.description.includes(tag))) return;
    await createTask({ name, due: todayET(), labels: await owners(), description: `${text}\n\nhttps://ops.embodiedphilosophy.com/ops/youtube ${tag}`, createdBy: 'YouTube pipeline' });
  } catch (e) { console.error('YouTube task', e.message); }
}
async function closeTask(kind, key) {
  if (taskBackend() !== 'database') return;
  try {
    const tag = `[yt:${kind}:${key}]`;
    for (const t of (await listTasks({ fresh: true })).filter(t => !t.completed && t.description.includes(tag))) await completeTask(t.id);
  } catch (e) { console.error('YouTube task', e.message); }
}
async function weekDone(week) {
  const left = (await listProposals()).filter(p => p.week_of === week && p.status === 'proposed');
  if (!left.length) await closeTask('week', week);
}

// ---------- the page ----------
// The cut on Vimeo is unlisted, so its player needs the private hash from its link (vimeo.com/ID/HASH); without it Vimeo shows
// "Sorry, we're having a little trouble". Cuts made before the link was kept get it once from Vimeo (VIMEO_TOKEN) and it is saved.
export const playerUrl = c => {
  if (!c.cut_vimeo_id) return '';
  const h = String(c.cut_link || '').match(/vimeo\.com\/\d+\/([0-9a-f]+)/i)?.[1] || String(c.player_url || '').match(/[?&]h=([0-9a-f]+)/i)?.[1];
  return `https://player.vimeo.com/video/${c.cut_vimeo_id}${h ? `?h=${h}` : ''}`;
};
async function fillLinks(cuts) {
  const token = process.env.VIMEO_TOKEN, base = (process.env.VIMEO_API_BASE || 'https://api.vimeo.com').replace(/\/$/, '');
  if (!token) return cuts;
  return Promise.all(cuts.map(async c => {
    if (!c.cut_vimeo_id || c.cut_link || c.status === 'published') return c;
    try {
      const r = await fetch(`${base}/videos/${c.cut_vimeo_id}?fields=link,player_embed_url`, { cache: 'no-store', headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.vimeo.*+json;version=3.4' } });
      if (!r.ok) return c;
      const j = await r.json();
      return await put({ ...c, cut_link: str(j.link), player_url: str(j.player_embed_url) });
    } catch { return c; }
  }));
}

export async function studio() {
  const [ps, cs0] = await Promise.all([listProposals(), listCuts()]);
  const cs = (await fillLinks(cs0)).map(c => ({ ...c, player: playerUrl(c) }));
  const weeks = [...new Set(ps.map(p => p.week_of))].sort();
  const week = weeks.at(-1) || '';
  return {
    week,
    proposals: ps.filter(p => p.week_of === week),
    // Approved in an earlier week and still on their way
    earlier: ps.filter(p => p.week_of !== week && (p.status === 'producing' || (p.status === 'proposed' && p.restored_at))),
    review: cs.filter(c => c.status !== 'published').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))),
    published: cs.filter(c => c.status === 'published').sort((a, b) => String(b.published_at).localeCompare(String(a.published_at))),
    skipped: ps.filter(p => p.status === 'skipped').sort((a, b) => String(b.skipped_at).localeCompare(String(a.skipped_at))),
    clipsets: (await listClipSets()).map(s => ({ ...s, clips: (s.clips || []).map(c => ({ ...c, player: clipPlayer(c) })) })),
  };
}

// ---------- Videos (Dec 2026): any Vimeo video → a YouTube cut and/or Instagram Reel clips ----------
// The Videos page lists the newest course videos on Vimeo (the replays the recording pipeline uploads) and searches the whole
// account. A video can go to YouTube (the same cut as a Monday proposal) or be sent for Reel clips: the pipeline's clips job
// finds 4–5 moments, cuts each to 9:16 with word-timed captions in EP's style, parks them on Vimeo and reports back (POST /clips/{id}).
// Staff can correct a clip's captions; it is rendered again ("recaption") and comes back through POST /clips/{id}/recaption.
// Records: kind 'clipset' in ops_youtube. A clip chosen for the week's Reel is copied to Drive, where the Instagram Feed takes videos.
const VAPI = () => (process.env.VIMEO_API_BASE || 'https://api.vimeo.com').replace(/\/$/, '');
async function vimeoGet(path) {
  const token = process.env.VIMEO_TOKEN;
  if (!token) throw new Error('Vimeo isn’t connected (VIMEO_TOKEN on the ep-ops project).');
  const r = await fetch(`${VAPI()}${path}`, { cache: 'no-store', headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.vimeo.*+json;version=3.4' } });
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(`Vimeo didn’t answer (${r.status}${e.error ? `: ${String(e.developer_message || e.error).slice(0, 160)}` : ''})`); }
  return r.json();
}
const VFIELDS = 'uri,name,duration,link,created_time,pictures.base_link';
// Our own cuts and clips aren't sources
const isSource = v => !/^\[(YT|Clip)\]/i.test(v.name || '');
const asVideo = v => ({ vimeo_id: String(v.uri || '').split('/').pop(), title: str(v.name), link: str(v.link), duration_sec: num(v.duration),
  picture: str(v.pictures?.base_link), created: str(v.created_time).slice(0, 10) });

// The newest uploads of at least 8 minutes: in practice the course replays the recording pipeline puts on Vimeo
export async function recentVideos({ limit = 18 } = {}) {
  const d = await vimeoGet(`/me/videos?sort=date&direction=desc&per_page=60&fields=${VFIELDS}`);
  return (d.data || []).filter(v => isSource(v) && (v.duration || 0) >= 8 * 60).slice(0, limit).map(asVideo);
}
export async function searchVideos(q) {
  const query = str(q).trim().slice(0, 100);
  if (query.length < 2) return [];
  // /me/videos has no "relevant" sort (Vimeo answers 400); "default" ranks a search by relevance
  const d = await vimeoGet(`/me/videos?query=${encodeURIComponent(query)}&sort=default&per_page=30&fields=${VFIELDS}`);
  return (d.data || []).filter(isSource).slice(0, 24).map(asVideo);
}
async function videoById(vimeo_id) {
  if (!/^\d{5,}$/.test(str(vimeo_id))) throw new Error('That isn’t a Vimeo video');
  return asVideo(await vimeoGet(`/videos/${vimeo_id}?fields=${VFIELDS}`));
}

// YouTube from any video: the Monday proposal for it if there is one, else a new proposal in the current week, then the usual approve
export async function cutForYouTube(vimeo_id, opts, who) {
  const ps = await listProposals();
  let p = ps.find(x => String(x.vimeo_id) === String(vimeo_id) && (x.status === 'proposed' || x.status === 'skipped'));
  if (!p) {
    if (ps.some(x => String(x.vimeo_id) === String(vimeo_id) && ['producing', 'ready', 'published'].includes(x.status))) throw new Error('This video already has a YouTube cut. Find it under YouTube review.');
    const v = await videoById(vimeo_id), week = [...new Set(ps.map(x => x.week_of))].sort().at(-1) || todayET();
    p = await put({ id: newId('yp_'), kind: 'proposal', status: 'proposed', created_at: now(), week_of: week, series: '', plays: null,
      ...v, teacher: str(opts.teacher), angle: '', reason: `Chosen on the Videos page by ${who}.`, chosen_by: who });
  }
  return approve(p.id, opts, who);
}

export const getClipSet = async id => { const r = await get(id); return r?.kind === 'clipset' ? r : null; };
export const listClipSets = async () => (await all('clipset')).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
export async function requestClips(vimeo_id, who, teacher = '') {
  const open = (await all('clipset')).find(s => String(s.vimeo_id) === String(vimeo_id) && s.status === 'finding');
  if (open) return open;
  const v = await videoById(vimeo_id);
  const set = { id: newId('vc_'), kind: 'clipset', status: 'finding', created_at: now(), ...v, teacher: str(teacher).replace(/\s+/g, ' ').trim().slice(0, 80), asked_by: who, asked_at: now(), clips: [], error: '' };
  await dispatch('clips', { vimeo_id: v.vimeo_id, set_id: set.id });
  return put(set);
}
export async function retryClips(id, who) {
  const s = await get(id);
  if (s?.kind !== 'clipset') throw new Error('Those clips are gone');
  await dispatch('clips', { vimeo_id: s.vimeo_id, set_id: s.id });
  return put({ ...s, status: 'finding', error: '', asked_by: who, asked_at: now() });
}
// Captions as the worker sends them: lines of a few words, times in seconds from the clip's start.
// [{ s, e, words: [{ w, s, e }] }]. Kept on each clip so staff can correct the words.
const capLines = v => (Array.isArray(v) ? v : []).map(l => {
  const words = (Array.isArray(l?.words) ? l.words : []).map(w => ({ w: str(w?.w).replace(/\s+/g, ' ').trim().slice(0, 60), s: num(w?.s), e: num(w?.e) }))
    .filter(w => w.w && w.s !== null && w.e !== null);
  return words.length ? { s: words[0].s, e: words.at(-1).e, words } : null;
}).filter(Boolean).slice(0, 300);
const capText = lines => lines.map(l => l.words.map(w => w.w).join(' ')).join(' ');

// From the worker: { clips: [{ start_sec, end_sec, why, opening_words, vimeo_id, link, captions, crop_x }] } or { error }
export async function saveClips(id, b = {}) {
  const s = await get(id);
  if (s?.kind !== 'clipset') throw new Error('No such clip set');
  if (b.error) return put({ ...s, status: 'failed', error: str(b.error).slice(0, 300) });
  const clips = (Array.isArray(b.clips) ? b.clips : []).filter(c => c?.vimeo_id).map(c => ({
    start_sec: num(c.start_sec), end_sec: num(c.end_sec), why: str(c.why).slice(0, 400), opening_words: str(c.opening_words).slice(0, 300),
    vimeo_id: str(c.vimeo_id), link: str(c.link), captions: capLines(c.captions), crop_x: num(c.crop_x) }));
  if (!clips.length) return put({ ...s, status: 'failed', error: 'The pipeline found no moments that stand alone as a Reel.' });
  const out = await put({ ...s, status: 'ready', clips, done_at: now() });
  await taskFor('clips', id, `Reel clips ready: ${s.title}`, `${clips.length} vertical clips from “${s.title}” are in Ops → Videos → Instagram clips. Choose one for the week's Reel.`);
  return out;
}

// A corrected line keeps its place in the clip. Same number of words: each keeps its own timing. Otherwise the line's
// time is shared out by word length, so the highlight still moves across it.
export function retime(line, text) {
  const ws = str(text).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).map(w => w.slice(0, 60));
  if (!ws.length) return null;
  if (ws.length === line.words.length) return { s: line.s, e: line.e, words: line.words.map((w, i) => ({ ...w, w: ws[i] })) };
  const total = ws.reduce((a, w) => a + w.length + 1, 0), span = Math.max(0.1, line.e - line.s);
  let t = line.s;
  return { s: line.s, e: line.e, words: ws.map(w => { const d = span * (w.length + 1) / total, o = { w, s: +t.toFixed(2), e: +(t + d).toFixed(2) }; t += d; return o; }) };
}

const RECAP_STUCK_MIN = 20;
// Staff corrected a clip's captions: texts is one string per caption line (an empty one drops the line). The clip is
// rendered again from the source with the new words (event "recaption"); the new clip replaces it when it arrives.
export async function recaptionClip(id, index, texts, who) {
  const s = await get(id), i = Number(index);
  const c = s?.kind === 'clipset' ? s.clips?.[i] : null;
  if (!c) throw new Error('That clip is gone');
  if (!c.captions?.length) throw new Error('This clip was made before captions could be edited. Ask for clips from the video again to get editable ones.');
  if (c.recaptioning && (Date.now() - Date.parse(c.recaption_asked_at || 0)) / 60e3 < RECAP_STUCK_MIN) throw new Error('The last correction is still being put into the video. Give it a few minutes.');
  if (!Array.isArray(texts) || texts.length !== c.captions.length) throw new Error('The captions changed while you were editing. Reload the page and try again.');
  const lines = c.captions.map((l, k) => retime(l, texts[k])).filter(Boolean);
  if (!lines.length) throw new Error('Keep at least one line of captions.');
  if (JSON.stringify(lines) === JSON.stringify(c.captions)) throw new Error('Nothing has changed yet.');
  await dispatch('recaption', { set_id: s.id, index: String(i), vimeo_id: s.vimeo_id, start: String(c.start_sec), end: String(c.end_sec),
    crop_x: c.crop_x === null || c.crop_x === undefined ? '' : String(c.crop_x), lines });
  const clips = s.clips.map((x, k) => k === i ? { ...x, recaptioning: true, recaption_asked_at: now(), recaption_by: who, recaption_error: '', pending_captions: lines } : x);
  return put({ ...s, clips });
}

// From the worker: { index, vimeo_id, link, captions, crop_x } (the new clip) or { index, error }
export async function saveRecaption(id, b = {}) {
  const s = await get(id);
  if (s?.kind !== 'clipset') throw new Error('No such clip set');
  const i = Number(b.index), c = s.clips?.[i];
  if (!c) throw new Error('No such clip');
  let next;
  if (b.error) next = { ...c, recaptioning: false, recaption_error: str(b.error).slice(0, 300) };
  else {
    if (!b.vimeo_id) throw new Error('vimeo_id is missing');
    const caps = capLines(b.captions).length ? capLines(b.captions) : (c.pending_captions || c.captions);
    const rest = { ...c };
    delete rest.pending_captions;
    // A clip already copied to Drive for a Reel is the old version: staff send the corrected one again
    next = { ...rest, vimeo_id: str(b.vimeo_id), link: str(b.link), captions: caps, crop_x: num(b.crop_x) ?? c.crop_x,
      opening_words: capText(caps).slice(0, 240), recaptioning: false, recaption_error: '', recaptioned_at: now(),
      old_vimeo_ids: [...(c.old_vimeo_ids || []), c.vimeo_id].slice(-5), drive_id: '', drive_name: '', resend: !!c.drive_id,
      library_id: '', library_name: '', library_error: '' };
    await retireInLibrary(c.library_id, LIBRARY_BY);   // the library offers the corrected clip instead (pushToLibrary adds it)
  }
  return put({ ...s, library: b.error ? s.library : '', clips: s.clips.map((x, k) => k === i ? next : x) });
}

export const clipPlayer = c => {
  const h = str(c.link).match(/vimeo\.com\/\d+\/([0-9a-f]+)/i)?.[1];
  return `https://player.vimeo.com/video/${c.vimeo_id}${h ? `?h=${h}` : ''}`;
};

// ---------- the Social video library (Dec 2026) ----------
// When a set of clips is ready, each clip is copied to Drive and listed in the Social Engine's Upload Log (the Library's Video tab),
// with a caption drafted from the teacher's own words, so the Reel maker can offer it. A clip remade with corrected captions
// replaces its library entry (the old row is marked retired). Nothing here is posted: staff still make and schedule the Reel.
const SOCIAL = { sheet: 'social' };
export const LIBRARY_HEAD = ['drive_file_id', 'uploaded_by', 'kind', 'file_name', 'width', 'height', 'duration', 'codec_ok', 'created_at',
  'source', 'title', 'teacher', 'caption', 'clip_ref', 'picture', 'retired'];
const LIBRARY_BY = 'Videos (automatic)';

// The caption to start from: what the teacher says in the clip, in quotation marks, their name, where it's from, and the link in bio
export function reelCaption(s, c) {
  let q = str(c.captions?.length ? capText(c.captions) : c.opening_words).replace(/\s+/g, ' ').trim().replace(/^["“”]+|["“”]+$/g, '');
  if (q.length > 900) { const cut = q.slice(0, 900), m = cut.match(/^[\s\S]*[.?!…](?=\s)/); q = (m && m[0].length > 300 ? m[0] : cut.replace(/\s\S*$/, '')) + '…'; }
  const teacher = str(s.teacher).trim(), title = str(s.title).trim().replace(/[.\s]+$/, '');
  return [`“${q}”`, teacher && `— ${teacher}`, '', title && `From ${title}.`, 'The full session is at the link in our bio.'].filter(x => x !== false && x !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Copy one clip from Vimeo to Drive and list it in the Upload Log → { id, name, picture }
async function copyClip(s, c, who, origin, extra = {}) {
  const { driveUploadConfigured, startUpload, shareFile } = await import('./driveupload');
  const { addPlain, readPlain, createTab, ensureColumns } = await import('./store');
  if (!driveUploadConfigured()) throw new Error('Uploads to Drive aren’t set up yet (DRIVE_UPLOAD_USER in Vercel).');
  const d = await vimeoGet(`/videos/${c.vimeo_id}?fields=download,files,pictures.base_link`);
  const files = [...(d.download || []), ...(d.files || [])].filter(f => f.link && (f.type === 'video/mp4' || /mp4/.test(f.type || '')) && f.height);
  const best = files.sort((a, b) => (b.height || 0) - (a.height || 0))[0];
  if (!best) throw new Error('Vimeo is still processing this clip. Try again in a few minutes.');
  const file = await fetch(best.link, { cache: 'no-store' });
  if (!file.ok) throw new Error(`Couldn’t fetch the clip from Vimeo (${file.status})`);
  const bytes = Buffer.from(await file.arrayBuffer());
  const name = `reel-${str(s.title).replace(/[^\w\- ]+/g, '').trim().slice(0, 50).replace(/\s+/g, '-').toLowerCase() || s.vimeo_id}-${Math.round(c.start_sec)}.mp4`;
  const { url } = await startUpload({ name, size: bytes.length, type: 'video/mp4', origin });
  const up = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: bytes });
  const j = await up.json().catch(() => ({}));
  if (!up.ok || !j.id) throw new Error('Drive didn’t accept the clip');
  await shareFile(j.id);
  try { await readPlain('Upload Log', SOCIAL); } catch { await createTab('Upload Log', LIBRARY_HEAD, [], SOCIAL); }
  await ensureColumns('Upload Log', LIBRARY_HEAD, SOCIAL);
  const picture = str(d.pictures?.base_link);
  await addPlain('Upload Log', { drive_file_id: j.id, uploaded_by: who, kind: 'video', file_name: name, width: best.width, height: best.height, duration: Math.round(c.end_sec - c.start_sec),
    codec_ok: 'TRUE', created_at: new Date().toISOString(), picture, ...extra }, { who, ...SOCIAL });
  return { id: j.id, name, picture };
}

async function retireInLibrary(driveId, who) {
  if (!driveId) return;
  const { readPlain, updatePlain } = await import('./store');
  const log = await readPlain('Upload Log', SOCIAL).catch(() => ({ rows: [] }));
  const row = log.rows.find(r => r.values.drive_file_id === driveId);
  if (row) await updatePlain('Upload Log', row.row, { retired: 'TRUE' }, { who, ...SOCIAL }).catch(e => console.error('Library retire', e.message));
}

const patchClip = async (id, i, ch) => { const s = await get(id); return put({ ...s, clips: s.clips.map((x, k) => k === i ? { ...x, ...ch } : x) }); };

// Send every clip of a ready set that isn't in the library yet. Runs after the worker's report (and after a teacher is added,
// a caption fix arrives, or staff press Try again). Never throws: each clip's problem is kept on the clip.
export async function pushToLibrary(id, origin) {
  let s = await get(id);
  if (s?.kind !== 'clipset' || s.status !== 'ready') return s;
  if (!str(s.teacher).trim()) return put({ ...s, library: 'needs-teacher' });
  s = await put({ ...s, library: 'sending', library_error: '' });
  for (let i = 0; i < s.clips.length; i++) {
    const c = (await get(id)).clips[i];
    if (!c || c.library_id || c.recaptioning) continue;
    try {
      const d = await copyClip(s, c, LIBRARY_BY, origin, { source: 'Reel clip', title: str(s.title).slice(0, 150), teacher: str(s.teacher), caption: reelCaption(s, c), clip_ref: `${s.id}:${i}` });
      await patchClip(id, i, { library_id: d.id, library_name: d.name, library_at: now(), library_error: '' });
    } catch (e) {
      console.error('Clip to library', s.id, i, e.message);
      await patchClip(id, i, { library_error: str(e.message).slice(0, 200) });
    }
  }
  const { refreshSite } = await import('./refresh');
  refreshSite();   // the Library and the Reel maker read the Upload Log through the cache every save expires
  s = await get(id);
  const missing = s.clips.filter(c => !c.library_id && !c.recaptioning).length;
  return put({ ...s, library: missing ? 'partial' : 'done', library_done_at: missing ? s.library_done_at || '' : now() });
}

export async function setClipsTeacher(id, teacher, who) {
  const s = await get(id);
  if (s?.kind !== 'clipset') throw new Error('Those clips are gone');
  const t = str(teacher).replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!t) throw new Error('Add the teacher’s name');
  return put({ ...s, teacher: t, teacher_by: who, library: s.library === 'needs-teacher' ? '' : s.library });
}

// "Use for this week's Reel": the clip's library copy (made now if it isn't there yet) → { id, name, duration, caption }
export async function clipToDrive(id, index, who, origin) {
  const s = await get(id), i = Number(index), c = s?.kind === 'clipset' ? s.clips?.[i] : null;
  if (!c) throw new Error('That clip is gone');
  if (c.recaptioning) throw new Error('Its corrected captions are still being put into the video. Give it a few minutes.');
  const caption = str(s.teacher).trim() ? reelCaption(s, c) : '';
  let driveId = c.library_id || c.drive_id, name = c.library_name || c.drive_name;
  if (!driveId) {
    const d = await copyClip(s, c, who, origin, { source: 'Reel clip', title: str(s.title).slice(0, 150), teacher: str(s.teacher), caption, clip_ref: `${s.id}:${i}` });
    driveId = d.id; name = d.name;
  }
  if (!c.library_id && !c.drive_id) { const { refreshSite } = await import('./refresh'); refreshSite(); }
  const fresh = await get(id);
  await put({ ...fresh, reel_index: i, clips: fresh.clips.map((x, k) => k === i ? { ...x, library_id: driveId, library_name: name, drive_id: driveId, drive_name: name, chosen_by: who, chosen_at: now(), resend: false } : x) });
  return { id: driveId, name, duration: c.end_sec - c.start_sec, caption };
}
