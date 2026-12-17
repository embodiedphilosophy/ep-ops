// What is on the Instagram profile right now (Dec 17 2026): the newest posts, so the Social grid can show the next post beside the
// real ones instead of only the plan. Read only.
//   From Post History (kept by lib/ops/igsync.js), with each post's picture borrowed from the plan row that published it or its archived
//   image; where neither exists (a post made in the Instagram app), the picture comes from Instagram itself when the Meta token is set.
import { readPlain } from './store';
import { thumbOf } from './socialengine';
import { fetchMedia, igConfigured } from './igsync';

const SHOW = { sheet: 'social', light: true };
const SHOWN = 9;
// Instagram's own picture addresses expire after a while, so they are fetched again at most every ten minutes
let live = { at: 0, byId: {} };
async function livePictures() {
  if (!igConfigured()) return {};
  if (Date.now() - live.at < 10 * 60000) return live.byId;
  try {
    const media = await fetchMedia({ max: 12 });
    live = { at: Date.now(), byId: Object.fromEntries(media.map(m => [m.id, { url: m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url, permalink: m.permalink, timestamp: m.timestamp, caption: m.caption || '', media_type: m.media_product_type === 'REELS' ? 'REELS' : m.media_type }])) };
  } catch (e) { console.error('Instagram pictures read failed', e.message); live.at = Date.now(); }
  return live.byId;
}

const etDate = iso => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : '');

// → [{ id, date, permalink, thumb, caption, kind }] newest first
export async function recentInstagram({ planRows = [], library = [] } = {}) {
  const hist = await readPlain('Post History', SHOW).catch(() => ({ rows: [] }));
  const byMedia = {}; for (const r of planRows) if (r.values.ig_feed_id) byMedia[r.values.ig_feed_id] = r.values;
  const byImage = Object.fromEntries(library.map(r => [r.values.image_id, r.values]));
  const pics = await livePictures();
  const fromHistory = hist.rows.map(r => r.values).filter(v => v.ig_media_id && v.posted_at && !/story/i.test(v.media_type || ''));
  // A post Instagram has that the sheet hasn't caught up with yet still shows
  for (const [id, m] of Object.entries(pics)) if (!fromHistory.some(v => v.ig_media_id === id)) fromHistory.push({ ig_media_id: id, posted_at: m.timestamp, permalink: m.permalink, caption: m.caption, media_type: m.media_type });
  return fromHistory.sort((a, b) => String(b.posted_at).localeCompare(String(a.posted_at))).slice(0, SHOWN).map(v => {
    const p = byMedia[v.ig_media_id], img = byImage[v.archived_image_id || p?.image_id];
    const thumb = thumbOf(p?.image_url || img?.public_url, p?.image_url ? '' : img?.drive_file_id) || pics[v.ig_media_id]?.url || '';
    return { id: v.ig_media_id, date: etDate(v.posted_at), permalink: v.permalink || pics[v.ig_media_id]?.permalink || '', thumb, caption: String(v.caption || '').slice(0, 140), kind: v.media_type || '' };
  });
}
