// Approved posts go out at their time (replaces the Make scenario "EP Social: Publish approved posts", which checked
// the Weekly Plan every 30 minutes). Every 10 minutes: each Approved row whose publish_date + publish_time_ET (New York)
// has come and whose caption has no [DRAFT]:
//   marked Publishing first (so it can never go out twice), then
//   Facebook (platforms say FB / Facebook): the picture is uploaded to the Page with the caption and link
//   Instagram (IG Feed / IG Story): through lib/ops/igpublish.js (single pictures, carousels, Reels, Stories; Make could
//     only do single pictures and marked Stories "Manual")
//   → Posted with posted_at, post_links and the ids; or Failed with the reason in `error`.
// A single picture that isn't public on Drive is read as the Upload account (lib/ops/socialimages.js) and handed to
// Instagram through an unpublished Page photo, as Make did, so private Drive pictures still post.
// A dry run (changes nothing) until SOCIAL_AUTOPUBLISH=live, META_PUBLISH=live and OPS_LIVE=1. Switch Make's
// "EP Social: Publish approved posts" off in the same minute, or a post could go out twice.
import { readPlain, updatePlain, ensureColumns } from './store';
import { etNow, timeKey, readSlides } from './socialengine';
import { publishPost, publishLive } from './igpublish';
import { readImage, driveIdOf } from './socialimages';
import { jobsHere } from '../crongate';

const TAB = 'Weekly Plan', SHEET = { sheet: 'social' };
const GRAPH = () => process.env.META_GRAPH_URL || 'https://graph.facebook.com/v21.0';
const WHO = 'Ops (scheduled post)';
export const isLive = () => process.env.SOCIAL_AUTOPUBLISH === 'live' && jobsHere() && publishLive();

const wantsFacebook = p => /\b(fb|facebook)\b/i.test(p || '');
const wantsFeed = p => /ig feed/i.test(p || '');
const wantsStory = p => /ig story/i.test(p || '');
const stamp = () => etNow().replace('T', ' ');

// Approved and its time reached (New York). A post that went out on one channel and failed on the other is retried
// on the missing channel only (see publishOne), once someone sets it back to Approved.
export function due(rows, now = etNow()) {
  return rows.filter(({ values: v }) => v.status === 'Approved' && /^\d{4}-\d{2}-\d{2}$/.test(v.publish_date || '')
    && `${v.publish_date}T${timeKey(v.publish_time_ET || '00:00')}` <= now);
}

let pageToken = null;
async function pageAccessToken() {
  if (process.env.META_PAGE_TOKEN) return process.env.META_PAGE_TOKEN;
  if (pageToken) return pageToken;
  const res = await fetch(`${GRAPH()}/${process.env.META_PAGE_ID}?fields=access_token&access_token=${encodeURIComponent(process.env.META_ACCESS_TOKEN || '')}`, { cache: 'no-store' });
  const j = await res.json().catch(() => ({}));
  if (!j.access_token) throw new Error(j.error?.message || 'couldn’t get the Facebook Page’s access (META_PAGE_ID / META_ACCESS_TOKEN)');
  return (pageToken = j.access_token);
}

// A picture to the Page. published=false keeps it off the Page but gives back a public address Instagram can fetch.
async function pagePhoto({ buf, type }, { message = '', published = true } = {}) {
  const form = new FormData();
  form.append('source', new Blob([buf], { type }), type === 'image/png' ? 'post.png' : 'post.jpg');
  form.append('published', String(published));
  if (message) form.append('message', message);
  form.append('access_token', await pageAccessToken());
  const res = await fetch(`${GRAPH()}/${process.env.META_PAGE_ID}/photos`, { method: 'POST', body: form, cache: 'no-store', signal: AbortSignal.timeout(60000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id) throw new Error(j.error?.message || `Facebook answered ${res.status}`);
  return j;   // { id, post_id }
}
async function photoSource(id) {
  const res = await fetch(`${GRAPH()}/${id}?fields=images&access_token=${encodeURIComponent(await pageAccessToken())}`, { cache: 'no-store' });
  const j = await res.json().catch(() => ({}));
  const src = j.images?.[0]?.source;
  if (!src) throw new Error(j.error?.message || 'Facebook didn’t give the picture’s address back');
  return src;
}

async function publishOne(v) {
  const kind = v.media_kind || (wantsStory(v.platforms) && !wantsFeed(v.platforms) ? 'story' : 'single');
  const done = {}, problems = [];
  let pic = null;
  const picture = async () => (pic ||= await readImage(driveIdOf(v.image_url) || String(v.image_url).replace(/^https:\/\/lh3\.googleusercontent\.com\/d\//, '')));
  if (v.facebook_id) { /* already on the Page */ } else if (wantsFacebook(v.platforms) && (kind === 'single' || kind === 'story')) {
    try {
      const fb = await pagePhoto(await picture(), { message: [v.caption, v.link].filter(Boolean).join('\n\n') });
      done.facebook_id = fb.post_id || fb.id; done.fb_photo = fb.id;
    } catch (e) { problems.push(`Facebook: ${e.message}`); }
  } else if (wantsFacebook(v.platforms)) problems.push(`Facebook: a ${kind} can’t go to the Page automatically; post it there by hand`);
  if (v.ig_media_id) { /* already on Instagram */ } else if (wantsFeed(v.platforms) || wantsStory(v.platforms)) {
    try {
      let post = { ...v, media_kind: kind };
      if (kind === 'single' || (kind === 'story' && !readSlides(v).length)) {
        // Instagram fetches the picture itself: hand it the Facebook photo's public address (made just for this when the post isn't going to Facebook)
        const src = done.fb_photo ? await photoSource(done.fb_photo) : await photoSource((await pagePhoto(await picture(), { published: false })).id);
        post = { ...post, image_url: src };
      }
      const r = await publishPost(post);
      done[kind === 'story' ? 'ig_story_id' : 'ig_feed_id'] = r.media_id; done.ig_media_id = r.media_id; done.permalink = r.permalink;
    } catch (e) { problems.push(`Instagram: ${e.message}`); }
  }
  return { done, problems, kind };
}

export async function runScheduled({ dry = !isLive(), now = etNow() } = {}) {
  const plan = await readPlain(TAB, SHEET);
  const rows = due(plan.rows, now);
  const out = { dry, due: rows.length, posted: 0, failed: 0, results: [] };
  if (!dry && rows.length) await ensureColumns(TAB, ['updated_by', 'ig_media_id', 'permalink'], SHEET);
  for (const { row, values: v } of rows) {
    const label = `${v.post_id || `row ${row}`} (${v.publish_date} ${v.publish_time_ET || ''})`;
    if (/\[DRAFT\]/.test(v.caption || '')) {
      out.results.push({ post: label, step: 'caption still has [DRAFT]' });
      if (!dry) { await updatePlain(TAB, row, { status: 'Failed', error: 'Caption still contains [DRAFT]. Edit the caption, then set status back to Approved.', updated_by: WHO }, { before: { status: 'Approved' }, who: WHO, ...SHEET }); out.failed++; }
      continue;
    }
    if (dry) {
      out.results.push({ post: label, would: [wantsFacebook(v.platforms) && 'Facebook', (wantsFeed(v.platforms) || wantsStory(v.platforms)) && 'Instagram'].filter(Boolean), kind: v.media_kind || 'single', slides: readSlides(v).length || undefined });
      continue;
    }
    try {
      // Publishing first, checked against Approved: a second run (or a "Post now" click) can't post it again
      await updatePlain(TAB, row, { status: 'Publishing', updated_by: WHO }, { before: { status: 'Approved' }, who: WHO, ...SHEET });
    } catch (e) { out.results.push({ post: label, step: 'skipped: changed a moment ago' }); continue; }
    const { done, problems } = await publishOne(v);
    const posted = Boolean(done.ig_media_id || done.facebook_id || v.ig_media_id || v.facebook_id);
    const fbId = done.facebook_id || v.facebook_id;
    const links = [done.permalink || v.permalink, fbId && `https://www.facebook.com/${fbId}`].filter(Boolean).join(' ');
    const changes = {
      status: problems.length ? 'Failed' : 'Posted', updated_by: WHO,
      ...(posted && { posted_at: stamp(), post_links: links }),
      ...(problems.length && { error: (posted ? 'Partly posted. ' : '') + problems.join(' · ').slice(0, 400) }),
      ...Object.fromEntries(['ig_feed_id', 'ig_story_id', 'facebook_id', 'ig_media_id', 'permalink'].filter(k => done[k]).map(k => [k, done[k]])),
    };
    await updatePlain(TAB, row, changes, { who: WHO, ...SHEET });
    if (problems.length) out.failed++; else out.posted++;
    out.results.push({ post: label, step: problems.length ? (posted ? 'partly posted' : 'failed') : 'posted', ...(problems.length && { problems }) });
  }
  return out;
}
